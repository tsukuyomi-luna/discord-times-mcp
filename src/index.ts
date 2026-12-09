import { createMcpHandler } from "agents/mcp/server";

import { verifyAccessRequest } from "./access";
import { createDiscordClient } from "./discord/client";
import { parseDiscordConfig } from "./env";
import type { DiscordConfig, Env } from "./env";
import { plainTextResponse, withNoStore } from "./http-response";
import { createTimesMcpServer } from "./tools/server";

const MCP_HANDLER_OPTIONS = {
	route: "/mcp",
	legacy: "reject",
	corsOptions: false,
} as const;

export default {
	async fetch(request, env, context) {
		try {
			await verifyAccessRequest(request, env);
		} catch {
			// 設定不備・署名不正・JWKS 取得失敗のどれでも中身を見せずに拒否する。理由をクライアントに返さない
			return plainTextResponse("Forbidden", 403);
		}

		let config: DiscordConfig;
		try {
			config = parseDiscordConfig(env);
		} catch {
			// 設定不備は利用者には直せないので詳細を返さず、Discord へも接続しない
			return plainTextResponse("Server error", 500);
		}

		const client = createDiscordClient({
			botToken: config.botToken,
			fetch: (input, init) => fetch(input, init),
			sleep: (milliseconds) => scheduler.wait(milliseconds),
		});
		const handler = createMcpHandler(
			() => createTimesMcpServer({ client, channelId: config.channelId }),
			MCP_HANDLER_OPTIONS,
		);

		try {
			return withNoStore(await handler(request, env, context));
		} catch {
			// MCP ハンドラーの想定外の失敗も、内部の情報を含めずに 500 として返す
			return plainTextResponse("Server error", 500);
		}
	},
} satisfies ExportedHandler<Env>;
