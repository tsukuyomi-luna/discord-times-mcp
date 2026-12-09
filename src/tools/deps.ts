import type { ToolAnnotations } from "@modelcontextprotocol/server";

import type { DiscordClient } from "../discord/client";

export type ToolDeps = {
	client: DiscordClient;
	channelId: string;
};

export const READ_ONLY_ANNOTATIONS = {
	readOnlyHint: true,
	openWorldHint: true,
} as const satisfies ToolAnnotations;
