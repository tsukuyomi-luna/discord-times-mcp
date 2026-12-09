import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { discordMessage } from "../testing/fixtures";
import {
	BOT_TOKEN,
	CHANNEL_ID,
	callTool,
	createAccessKeys,
	discordPath,
	mockFetch,
	textOf,
} from "../testing/harness";
import type { AccessKeys } from "../testing/harness";

let keys: AccessKeys;

beforeAll(async () => {
	keys = await createAccessKeys();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("get_messages", () => {
	it("固定チャンネルのメッセージを古い順に整形して返す", async () => {
		const { discordCalls } = mockFetch(keys, () =>
			Response.json([
				discordMessage({
					id: "200000000000000003",
					content: "newer reply",
					edited_timestamp: "2026-12-01T10:05:00.000000+00:00",
					message_reference: { type: 0, message_id: "200000000000000002", channel_id: CHANNEL_ID },
					reactions: [
						{ count: 2, me: false, emoji: { id: null, name: "👍" } },
						{ count: 1, me: false, emoji: { id: "700000000000000001", name: "party" } },
					],
				}),
				discordMessage({
					id: "200000000000000002",
					author: { id: "500000000000000002", username: "helper", global_name: null, bot: true },
					content: "",
					attachments: [
						{
							id: "600000000000000001",
							filename: "photo.png",
							url: "https://cdn.discordapp.com/attachments/photo.png",
							proxy_url: "https://media.discordapp.net/attachments/photo.png",
							content_type: "image/png",
							size: 1234,
						},
					],
					embeds: [
						{ type: "link", title: "Example", url: "https://example.com/", description: "desc" },
					],
					thread: { id: "300000000000000001", name: "thread one", type: 11 },
				}),
			]),
		);

		const result = await callTool(keys, "get_messages", { limit: 2, before: "200000000000000010" });

		expect(discordCalls).toHaveLength(1);
		const [call] = discordCalls;
		expect(discordPath(call!.url)).toBe(`/channels/${CHANNEL_ID}/messages`);
		expect(Object.fromEntries(call!.url.searchParams)).toEqual({
			limit: "2",
			before: "200000000000000010",
		});
		expect(call!.method).toBe("GET");
		expect(call!.cache).toBe("no-store");
		expect(call!.headers.get("Authorization")).toBe(`Bot ${BOT_TOKEN}`);

		expect(result.isError).toBeUndefined();
		expect(result.structuredContent).toEqual({
			messages: [
				{
					id: "200000000000000002",
					author: { id: "500000000000000002", username: "helper", globalName: null, bot: true },
					content: "",
					timestamp: "2026-12-01T10:00:00.000000+00:00",
					editedTimestamp: null,
					attachments: [
						{
							filename: "photo.png",
							url: "https://cdn.discordapp.com/attachments/photo.png",
							contentType: "image/png",
							size: 1234,
						},
					],
					embeds: [{ title: "Example", url: "https://example.com/", description: "desc" }],
					reactions: [],
					replyToMessageId: null,
					thread: { id: "300000000000000001", name: "thread one" },
				},
				{
					id: "200000000000000003",
					author: {
						id: "500000000000000001",
						username: "times_owner",
						globalName: "Times Owner",
						bot: false,
					},
					content: "newer reply",
					timestamp: "2026-12-01T10:00:00.000000+00:00",
					editedTimestamp: "2026-12-01T10:05:00.000000+00:00",
					attachments: [],
					embeds: [],
					reactions: [
						{ emoji: "👍", count: 2 },
						{ emoji: ":party:", count: 1 },
					],
					replyToMessageId: "200000000000000002",
					thread: null,
				},
			],
		});
		expect(textOf(result)).toBe(
			[
				"[2026-12-01T10:00:00.000000+00:00] helper [bot] (message 200000000000000002)",
				"attachment: photo.png (image/png, 1234 bytes) https://cdn.discordapp.com/attachments/photo.png",
				"embed: Example | https://example.com/ | desc",
				"thread: thread one (300000000000000001)",
				"",
				"[2026-12-01T10:00:00.000000+00:00] Times Owner @times_owner (message 200000000000000003)",
				"edited: 2026-12-01T10:05:00.000000+00:00",
				"reply to: 200000000000000002",
				"newer reply",
				"reactions: 👍 2, :party: 1",
			].join("\n"),
		);
	});

	it("引数が無ければ limit=50 だけで最新を取得する", async () => {
		const { discordCalls } = mockFetch(keys, () => Response.json([]));

		const result = await callTool(keys, "get_messages", {});

		expect(Object.fromEntries(discordCalls[0]!.url.searchParams)).toEqual({ limit: "50" });
		expect(result.structuredContent).toEqual({ messages: [] });
	});

	it.each([
		["before と after", { before: "200000000000000001", after: "200000000000000002" }],
		["after と around", { after: "200000000000000001", around: "200000000000000002" }],
		["limit が 0", { limit: 0 }],
		["limit が 101", { limit: 101 }],
		["snowflake でない before", { before: "latest" }],
	])("%s の指定は Discord へ通信せずに入力エラーにする", async (_label, args) => {
		const { discordCalls } = mockFetch(keys, () => Response.json([]));

		const result = await callTool(keys, "get_messages", args);

		expect(result.isError).toBe(true);
		expect(textOf(result)).toContain("Input validation error");
		expect(discordCalls).toHaveLength(0);
	});

	it("tool 経由でも 429 は retry_after だけ待って再試行する", async () => {
		let attempts = 0;
		const { discordCalls } = mockFetch(keys, () => {
			attempts += 1;
			if (attempts === 1) {
				return Response.json({ retry_after: 0.01 }, { status: 429 });
			}

			return Response.json([discordMessage()]);
		});

		const result = await callTool(keys, "get_messages", {});

		expect(discordCalls).toHaveLength(2);
		expect(result.isError).toBeUndefined();
		expect(result.structuredContent).toMatchObject({ messages: [{ id: "200000000000000001" }] });
	});

	it("500 は再試行せずにエラーを返す", async () => {
		const { discordCalls } = mockFetch(keys, () => new Response("upstream body", { status: 500 }));

		const result = await callTool(keys, "get_messages", {});

		expect(discordCalls).toHaveLength(1);
		expect(result.isError).toBe(true);
		expect(textOf(result)).toBe("Discord is temporarily unavailable. Try again later.");
	});
});
