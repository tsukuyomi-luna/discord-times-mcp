import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
	BOT_TOKEN,
	TEST_ENV,
	callWorker,
	createAccessKeys,
	mcpRequest,
	mockFetch,
} from "./testing/harness";
import type { AccessKeys } from "./testing/harness";

let keys: AccessKeys;

beforeAll(async () => {
	keys = await createAccessKeys();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("Access による保護", () => {
	it("assertion が無ければ外部へ通信せずに 403 を返す", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch");

		const response = await callWorker(mcpRequest({ method: "tools/list", params: {} }));

		expect(response.status).toBe(403);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.text()).toBe("Forbidden");
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it.each([
		["別の Access application の aud", { audience: "another-application" }],
		["期限切れ", { expiresAt: Math.floor(Date.now() / 1_000) - 60 }],
	])("%s の assertion は 403 にする", async (_label, options) => {
		const { discordCalls } = mockFetch(keys, () => Response.json([]));
		const assertion = await keys.sign(options);

		const response = await callWorker(mcpRequest({ method: "tools/list", params: {}, assertion }));

		expect(response.status).toBe(403);
		expect(await response.text()).toBe("Forbidden");
		expect(discordCalls).toHaveLength(0);
	});

	it.each([
		["http の team domain", "http://team.cloudflareaccess.com"],
		["Access 以外のホスト", "https://team.example.com"],
		["パス付き", "https://team.cloudflareaccess.com/extra"],
	])("TEAM_DOMAIN が %s なら 403 にする", async (_label, teamDomain) => {
		mockFetch(keys, () => Response.json([]));
		const assertion = await keys.sign();

		const response = await callWorker(mcpRequest({ method: "tools/list", params: {}, assertion }), {
			...TEST_ENV,
			TEAM_DOMAIN: teamDomain,
		});

		expect(response.status).toBe(403);
	});

	it("正しい assertion なら read-only の4 tool を返す", async () => {
		const { discordCalls } = mockFetch(keys, () => Response.json([]));
		const assertion = await keys.sign();

		const response = await callWorker(mcpRequest({ method: "tools/list", params: {}, assertion }));
		const body: {
			result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] };
		} = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body.result.tools.map((tool) => tool.name)).toEqual([
			"get_messages",
			"get_message",
			"list_threads",
			"get_thread_messages",
		]);
		expect(body.result.tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
		expect(discordCalls).toHaveLength(0);
	});
});

describe("Discord の設定", () => {
	it.each([
		["bot token が未設定", { DISCORD_BOT_TOKEN: undefined }],
		["bot token が空白だけ", { DISCORD_BOT_TOKEN: "  \n" }],
		["チャンネル ID が未設定", { DISCORD_CHANNEL_ID: undefined }],
		["チャンネル ID が snowflake でない", { DISCORD_CHANNEL_ID: "times" }],
	])("%s なら Discord へ通信せずに 500 を返す", async (_label, overrides) => {
		const { discordCalls } = mockFetch(keys, () => Response.json([]));
		const assertion = await keys.sign();
		const request = mcpRequest({
			method: "tools/call",
			params: { name: "get_messages", arguments: {} },
			assertion,
		});

		const response = await callWorker(request, { ...TEST_ENV, ...overrides });

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.text()).toBe("Server error");
		expect(discordCalls).toHaveLength(0);
	});

	it("401 を受けたらトークンを含まないエラーを tool 結果で返す", async () => {
		mockFetch(keys, () =>
			Response.json({ message: `401: Unauthorized ${BOT_TOKEN}` }, { status: 401 }),
		);
		const assertion = await keys.sign();
		const request = mcpRequest({
			method: "tools/call",
			params: { name: "get_messages", arguments: {} },
			assertion,
		});

		const response = await callWorker(request);
		const text = await response.text();

		expect(response.status).toBe(200);
		expect(text).toContain("Discord rejected the bot token.");
		expect(text).not.toContain(BOT_TOKEN);
		expect(text).not.toContain("Unauthorized");
	});
});
