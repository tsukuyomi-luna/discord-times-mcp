import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { discordMessage } from "../testing/fixtures";
import {
	CHANNEL_ID,
	callTool,
	createAccessKeys,
	discordPath,
	mockFetch,
	textOf,
} from "../testing/harness";
import type { AccessKeys } from "../testing/harness";

const MESSAGE_ID = "200000000000000005";
const PARENT_ID = "200000000000000004";

let keys: AccessKeys;

beforeAll(async () => {
	keys = await createAccessKeys();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("get_message", () => {
	it("返信でなければ1件だけ取得して replyTo を null にする", async () => {
		const { discordCalls } = mockFetch(keys, () =>
			Response.json(discordMessage({ id: MESSAGE_ID })),
		);

		const result = await callTool(keys, "get_message", { messageId: MESSAGE_ID });

		expect(discordCalls.map((call) => discordPath(call.url))).toEqual([
			`/channels/${CHANNEL_ID}/messages/${MESSAGE_ID}`,
		]);
		expect(result.structuredContent).toMatchObject({ message: { id: MESSAGE_ID }, replyTo: null });
	});

	it("referenced_message があれば追加の取得をせずに返信先として返す", async () => {
		const { discordCalls } = mockFetch(keys, () =>
			Response.json(
				discordMessage({
					id: MESSAGE_ID,
					type: 19,
					content: "reply",
					message_reference: { type: 0, message_id: PARENT_ID, channel_id: CHANNEL_ID },
					referenced_message: discordMessage({ id: PARENT_ID, content: "parent" }),
				}),
			),
		);

		const result = await callTool(keys, "get_message", { messageId: MESSAGE_ID });

		expect(discordCalls).toHaveLength(1);
		expect(result.structuredContent).toMatchObject({
			message: { id: MESSAGE_ID, replyToMessageId: PARENT_ID },
			replyTo: { id: PARENT_ID, content: "parent" },
		});
		expect(textOf(result)).toContain("Replied-to message:");
	});

	it("referenced_message が無ければ同じチャンネルの返信先を1回だけ取得する", async () => {
		const { discordCalls } = mockFetch(keys, (url) => {
			if (discordPath(url).endsWith(`/messages/${PARENT_ID}`)) {
				return Response.json(discordMessage({ id: PARENT_ID, content: "parent" }));
			}

			return Response.json(
				discordMessage({
					id: MESSAGE_ID,
					message_reference: { type: 0, message_id: PARENT_ID, channel_id: CHANNEL_ID },
				}),
			);
		});

		const result = await callTool(keys, "get_message", { messageId: MESSAGE_ID });

		expect(discordCalls.map((call) => discordPath(call.url))).toEqual([
			`/channels/${CHANNEL_ID}/messages/${MESSAGE_ID}`,
			`/channels/${CHANNEL_ID}/messages/${PARENT_ID}`,
		]);
		expect(result.structuredContent).toMatchObject({
			replyTo: { id: PARENT_ID, content: "parent" },
		});
	});

	it("返信先が削除されていれば replyTo を null にする", async () => {
		mockFetch(keys, (url) => {
			if (discordPath(url).endsWith(`/messages/${PARENT_ID}`)) {
				return Response.json({ message: "Unknown Message", code: 10008 }, { status: 404 });
			}

			return Response.json(
				discordMessage({ id: MESSAGE_ID, message_reference: { type: 0, message_id: PARENT_ID } }),
			);
		});

		const result = await callTool(keys, "get_message", { messageId: MESSAGE_ID });

		expect(result.isError).toBeUndefined();
		expect(result.structuredContent).toMatchObject({
			message: { replyToMessageId: PARENT_ID },
			replyTo: null,
		});
	});

	it("他チャンネルを指す参照は取得しない", async () => {
		const { discordCalls } = mockFetch(keys, () =>
			Response.json(
				discordMessage({
					id: MESSAGE_ID,
					message_reference: { type: 0, message_id: PARENT_ID, channel_id: "400000000000000001" },
				}),
			),
		);

		const result = await callTool(keys, "get_message", { messageId: MESSAGE_ID });

		expect(discordCalls).toHaveLength(1);
		expect(result.structuredContent).toMatchObject({ replyTo: null });
	});

	it("転送メッセージの参照は返信として扱わない", async () => {
		const { discordCalls } = mockFetch(keys, () =>
			Response.json(
				discordMessage({
					id: MESSAGE_ID,
					message_reference: { type: 1, message_id: PARENT_ID, channel_id: CHANNEL_ID },
				}),
			),
		);

		const result = await callTool(keys, "get_message", { messageId: MESSAGE_ID });

		expect(discordCalls).toHaveLength(1);
		expect(result.structuredContent).toMatchObject({
			message: { replyToMessageId: null },
			replyTo: null,
		});
	});

	it("メッセージが無ければ 404 の説明を返す", async () => {
		mockFetch(keys, () =>
			Response.json({ message: "Unknown Message", code: 10008 }, { status: 404 }),
		);

		const result = await callTool(keys, "get_message", { messageId: MESSAGE_ID });

		expect(result.isError).toBe(true);
		expect(textOf(result)).toBe("The requested message, thread, or channel was not found.");
	});
});
