import { describe, expect, it } from "vitest";

import { createDiscordClient } from "./client";
import { DiscordHttpError, DiscordRateLimitError } from "./errors";

const CHANNEL_ID = "100000000000000001";
const SIGNAL = new AbortController().signal;

describe("createDiscordClient", () => {
	it("Bot トークン・User-Agent・no-store・manual redirect を付けた GET を送る", async () => {
		const { client, requests } = createFakeClient([Response.json([])]);

		await client.getMessages(
			CHANNEL_ID,
			{ limit: 20, cursor: { kind: "after", messageId: "200000000000000001" } },
			SIGNAL,
		);

		expect(requests).toHaveLength(1);
		const [request] = requests;
		expect(request?.url).toBe(
			`https://discord.com/api/v10/channels/${CHANNEL_ID}/messages?limit=20&after=200000000000000001`,
		);
		expect(request?.init.method).toBe("GET");
		expect(request?.init.cache).toBe("no-store");
		expect(request?.init.redirect).toBe("manual");
		const headers = new Headers(request?.init.headers);
		expect(headers.get("Authorization")).toBe("Bot test-token");
		expect(headers.get("User-Agent")).toBe(
			"DiscordBot (https://github.com/tsukuyomi-luna/discord-times-mcp, 0.1.0)",
		);
	});

	it("429 なら body の retry_after だけ待って1回だけ再試行する", async () => {
		const { client, requests, sleeps } = createFakeClient([
			Response.json(
				{ message: "You are being rate limited.", retry_after: 0.25, global: false },
				{ status: 429 },
			),
			Response.json([]),
		]);

		const messages = await client.getMessages(CHANNEL_ID, { limit: 50, cursor: undefined }, SIGNAL);

		expect(messages).toEqual([]);
		expect(sleeps).toEqual([250]);
		expect(requests).toHaveLength(2);
	});

	it("body に retry_after が無ければ Retry-After ヘッダーの秒数だけ待つ", async () => {
		const { client, sleeps } = createFakeClient([
			new Response("rate limited", { status: 429, headers: { "Retry-After": "1" } }),
			Response.json([]),
		]);

		await client.getMessages(CHANNEL_ID, { limit: 50, cursor: undefined }, SIGNAL);

		expect(sleeps).toEqual([1_000]);
	});

	it("2回続けて 429 ならエラーにして3回目を送らない", async () => {
		const { client, requests } = createFakeClient([
			Response.json({ retry_after: 0.1 }, { status: 429 }),
			Response.json({ retry_after: 0.1 }, { status: 429 }),
		]);

		await expect(
			client.getMessages(CHANNEL_ID, { limit: 50, cursor: undefined }, SIGNAL),
		).rejects.toThrow(DiscordRateLimitError);
		expect(requests).toHaveLength(2);
	});

	it("待ち時間が上限の5秒を超える 429 は待たずにエラーにする", async () => {
		const { client, requests, sleeps } = createFakeClient([
			Response.json({ retry_after: 5.5 }, { status: 429 }),
		]);

		await expect(
			client.getMessages(CHANNEL_ID, { limit: 50, cursor: undefined }, SIGNAL),
		).rejects.toThrow("exceeds the limit");
		expect(sleeps).toEqual([]);
		expect(requests).toHaveLength(1);
	});

	it("retry_after を読めない 429 は待たずにエラーにする", async () => {
		const { client, sleeps } = createFakeClient([new Response("rate limited", { status: 429 })]);

		await expect(
			client.getMessages(CHANNEL_ID, { limit: 50, cursor: undefined }, SIGNAL),
		).rejects.toThrow("no usable retry_after");
		expect(sleeps).toEqual([]);
	});

	it.each([500, 502, 403])("%i は再試行せずに DiscordHttpError にする", async (status) => {
		const { client, requests, sleeps } = createFakeClient([new Response("error", { status })]);

		const result = client.getMessage(CHANNEL_ID, "200000000000000001", SIGNAL);

		await expect(result).rejects.toThrow(DiscordHttpError);
		await expect(result).rejects.toMatchObject({ status });
		expect(requests).toHaveLength(1);
		expect(sleeps).toEqual([]);
	});

	it("リダイレクトは追わずにエラーにする", async () => {
		const { client, requests } = createFakeClient([
			new Response(null, { status: 302, headers: { Location: "https://example.com/" } }),
		]);

		await expect(client.getChannel(CHANNEL_ID, SIGNAL)).rejects.toMatchObject({ status: 302 });
		expect(requests).toHaveLength(1);
	});

	it("期待した形でない応答は DiscordResponseError にする", async () => {
		const { client } = createFakeClient([Response.json({ id: CHANNEL_ID })]);

		await expect(client.getChannel(CHANNEL_ID, SIGNAL)).rejects.toThrow(
			"Discord response did not match the expected shape.",
		);
	});

	it("アーカイブ済み公開スレッドを limit と before 付きで取得する", async () => {
		const { client, requests } = createFakeClient([
			Response.json({ threads: [], members: [], has_more: false }),
		]);

		await client.getArchivedPublicThreads(
			CHANNEL_ID,
			{ limit: 10, before: "2026-12-01T00:00:00.000Z" },
			SIGNAL,
		);

		expect(requests[0]?.url).toBe(
			`https://discord.com/api/v10/channels/${CHANNEL_ID}/threads/archived/public?limit=10&before=2026-12-01T00%3A00%3A00.000Z`,
		);
	});
});

type RecordedRequest = {
	url: string;
	init: RequestInit;
};

function createFakeClient(responses: Response[]): {
	client: ReturnType<typeof createDiscordClient>;
	requests: RecordedRequest[];
	sleeps: number[];
} {
	const requests: RecordedRequest[] = [];
	const sleeps: number[] = [];
	const queue = [...responses];

	const client = createDiscordClient({
		botToken: "test-token",
		fetch: async (input, init) => {
			requests.push({ url: urlOf(input), init: init ?? {} });

			const response = queue.shift();
			if (response === undefined) {
				throw new Error("No more fake responses.");
			}

			return response;
		},
		sleep: async (milliseconds) => {
			sleeps.push(milliseconds);
		},
	});

	return { client, requests, sleeps };
}

function urlOf(input: RequestInfo | URL): string {
	if (input instanceof Request) {
		return input.url;
	}

	return input instanceof URL ? input.href : input;
}
