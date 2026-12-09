import { McpServer } from "@modelcontextprotocol/server";

import packageJson from "../../package.json" with { type: "json" };
import type { ToolDeps } from "./deps";
import { registerGetMessageTool } from "./get-message";
import { registerGetMessagesTool } from "./get-messages";
import { registerGetThreadMessagesTool } from "./get-thread-messages";
import { registerListThreadsTool } from "./list-threads";

const SERVER_INSTRUCTIONS =
	"Read-only access to one Discord times channel and its threads. The channel is fixed by the server; tools never take a channel or guild ID. Use get_messages for recent posts, list_threads and get_thread_messages for threads, and get_message for one post with its reply target.";

export function createTimesMcpServer(deps: ToolDeps): McpServer {
	const server = new McpServer(
		{
			name: packageJson.name,
			version: packageJson.version,
		},
		{
			instructions: SERVER_INSTRUCTIONS,
			// 応答はチャンネルの最新状態に依存し、利用者ごとに異なるので共有キャッシュさせない
			cacheHints: {
				"server/discover": { ttlMs: 0, cacheScope: "private" },
				"tools/list": { ttlMs: 0, cacheScope: "private" },
			},
		},
	);

	registerGetMessagesTool(server, deps);
	registerGetMessageTool(server, deps);
	registerListThreadsTool(server, deps);
	registerGetThreadMessagesTool(server, deps);

	return server;
}
