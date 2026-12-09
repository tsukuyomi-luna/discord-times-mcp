import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { discordMessage, discordThread } from "../testing/fixtures";
import {
	CHANNEL_ID,
	callTool,
	createAccessKeys,
	discordPath,
	mockFetch,
	textOf,
} from "../testing/harness";
import type { AccessKeys } from "../testing/harness";

const THREAD_ID = "300000000000000001";

let keys: AccessKeys;

beforeAll(async () => {
	keys = await createAccessKeys();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("get_thread_messages", () => {
	it("親チャンネルを確認してからスレッドのメッセージを取得する", async () => {
		const { discordCalls } = mockFetch(keys, (url) => {
			if (discordPath(url) === `/channels/${THREAD_ID}`) {
				return Response.json(discordThread({ id: THREAD_ID }));
			}

			return Response.json([
				discordMessage({ id: "200000000000000020", channel_id: THREAD_ID, content: "in thread" }),
			]);
		});

		const result = await callTool(keys, "get_thread_messages", {
			threadId: THREAD_ID,
			limit: 5,
			around: "200000000000000020",
		});

		expect(discordCalls.map((call) => `${discordPath(call.url)}${call.url.search}`)).toEqual([
			`/channels/${THREAD_ID}`,
			`/channels/${THREAD_ID}/messages?limit=5&around=200000000000000020`,
		]);
		expect(result.structuredContent).toMatchObject({
			thread: { id: THREAD_ID, name: "thread one" },
			messages: [{ id: "200000000000000020", content: "in thread" }],
		});
		expect(textOf(result)).toMatch(/^Thread: thread one \(300000000000000001\)/u);
	});

	it.each([
		[
			"親が別チャンネルのスレッド",
			discordThread({ id: THREAD_ID, parent_id: "400000000000000001" }),
		],
		[
			"スレッドでないテキストチャンネル",
			{ id: THREAD_ID, type: 0, guild_id: "900000000000000001", parent_id: null },
		],
		["固定チャンネル自身", { id: CHANNEL_ID, type: 0, guild_id: "900000000000000001" }],
	])("%s は拒否してメッセージを取得しない", async (_label, channel) => {
		const { discordCalls } = mockFetch(keys, (url) => {
			if (discordPath(url).endsWith("/messages")) {
				return Response.json([discordMessage({ content: "secret" })]);
			}

			return Response.json(channel);
		});

		const result = await callTool(keys, "get_thread_messages", { threadId: String(channel["id"]) });

		expect(discordCalls).toHaveLength(1);
		expect(result.isError).toBe(true);
		expect(result.structuredContent).toBeUndefined();
		expect(textOf(result)).toBe(
			"The requested ID is not a thread under the configured channel, so it cannot be read.",
		);
		expect(textOf(result)).not.toContain("secret");
	});

	it("before と after を同時に指定したら入力エラーにする", async () => {
		const { discordCalls } = mockFetch(keys, () => Response.json([]));

		const result = await callTool(keys, "get_thread_messages", {
			threadId: THREAD_ID,
			before: "200000000000000001",
			after: "200000000000000002",
		});

		expect(result.isError).toBe(true);
		expect(discordCalls).toHaveLength(0);
	});
});
