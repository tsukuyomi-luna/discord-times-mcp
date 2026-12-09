import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { discordThread } from "../testing/fixtures";
import {
	CHANNEL_ID,
	GUILD_ID,
	callTool,
	createAccessKeys,
	discordPath,
	mockFetch,
	textOf,
} from "../testing/harness";
import type { AccessKeys, DiscordHandler } from "../testing/harness";

const ACTIVE_THREAD = discordThread({ id: "300000000000000001", name: "active one" });
const ARCHIVED_THREAD = discordThread({
	id: "300000000000000002",
	name: "archived one",
	thread_metadata: {
		archived: true,
		locked: false,
		auto_archive_duration: 1440,
		archive_timestamp: "2026-11-20T00:00:00.000000+00:00",
		create_timestamp: "2026-11-19T00:00:00.000000+00:00",
	},
});

let keys: AccessKeys;

beforeAll(async () => {
	keys = await createAccessKeys();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("list_threads", () => {
	it("アクティブは親チャンネルの公開スレッドだけに絞り、アーカイブ済みと合わせて返す", async () => {
		const { discordCalls } = mockFetch(keys, routeThreads({ hasMore: true }));

		const result = await callTool(keys, "list_threads", {
			limit: 1,
			before: "2026-12-01T00:00:00Z",
		});

		const paths = discordCalls.map((call) => `${discordPath(call.url)}${call.url.search}`);
		expect(paths.toSorted()).toEqual(
			[
				`/channels/${CHANNEL_ID}`,
				`/guilds/${GUILD_ID}/threads/active`,
				`/channels/${CHANNEL_ID}/threads/archived/public?limit=1&before=2026-12-01T00%3A00%3A00Z`,
			].toSorted(),
		);
		expect(result.structuredContent).toEqual({
			active: [
				{
					id: "300000000000000001",
					name: "active one",
					archived: false,
					locked: false,
					messageCount: 3,
					lastMessageId: "200000000000000009",
					createdAt: "2026-12-01T08:00:00.000000+00:00",
					archiveTimestamp: "2026-12-01T09:00:00.000000+00:00",
				},
			],
			archived: {
				threads: [
					{
						id: "300000000000000002",
						name: "archived one",
						archived: true,
						locked: false,
						messageCount: 3,
						lastMessageId: "200000000000000009",
						createdAt: "2026-11-19T00:00:00.000000+00:00",
						archiveTimestamp: "2026-11-20T00:00:00.000000+00:00",
					},
				],
				hasMore: true,
				nextBefore: "2026-11-20T00:00:00.000000+00:00",
			},
		});
		expect(textOf(result)).toContain(
			"More archived threads: pass before=2026-11-20T00:00:00.000000+00:00",
		);
	});

	it("scope が active ならアーカイブ済みを取得しない", async () => {
		const { discordCalls } = mockFetch(keys, routeThreads({ hasMore: false }));

		const result = await callTool(keys, "list_threads", { scope: "active" });

		expect(discordCalls.map((call) => discordPath(call.url))).toEqual([
			`/channels/${CHANNEL_ID}`,
			`/guilds/${GUILD_ID}/threads/active`,
		]);
		expect(result.structuredContent).toMatchObject({ archived: null });
	});

	it("scope が archived なら既定の limit=50 でアーカイブ済みだけを取得する", async () => {
		const { discordCalls } = mockFetch(keys, routeThreads({ hasMore: false }));

		const result = await callTool(keys, "list_threads", { scope: "archived" });

		expect(discordCalls).toHaveLength(1);
		expect(Object.fromEntries(discordCalls[0]!.url.searchParams)).toEqual({ limit: "50" });
		expect(result.structuredContent).toMatchObject({
			active: null,
			archived: { hasMore: false, nextBefore: null },
		});
	});

	it.each([
		["ISO 8601 でない before", { before: "yesterday" }],
		["limit が 101", { limit: 101 }],
	])("%s は入力エラーにする", async (_label, args) => {
		const { discordCalls } = mockFetch(keys, routeThreads({ hasMore: false }));

		const result = await callTool(keys, "list_threads", args);

		expect(result.isError).toBe(true);
		expect(discordCalls).toHaveLength(0);
	});
});

function routeThreads({ hasMore }: { hasMore: boolean }): DiscordHandler {
	return (url) => {
		const path = discordPath(url);

		if (path === `/channels/${CHANNEL_ID}`) {
			return Response.json({ id: CHANNEL_ID, type: 0, guild_id: GUILD_ID, name: "times" });
		}
		if (path === `/guilds/${GUILD_ID}/threads/active`) {
			return Response.json({
				threads: [
					ACTIVE_THREAD,
					discordThread({
						id: "300000000000000010",
						name: "other channel",
						parent_id: "400000000000000001",
					}),
					discordThread({ id: "300000000000000011", name: "private", type: 12 }),
				],
				members: [],
			});
		}
		if (path === `/channels/${CHANNEL_ID}/threads/archived/public`) {
			return Response.json({ threads: [ARCHIVED_THREAD], members: [], has_more: hasMore });
		}

		throw new Error(`Unexpected Discord path: ${path}`);
	};
}
