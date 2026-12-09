import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { DiscordClient } from "../discord/client";
import { DiscordResponseError } from "../discord/errors";
import { threadViewSchema, toThreadView } from "../discord/format";
import type { ThreadView } from "../discord/format";
import { CHANNEL_TYPE } from "../discord/types";
import { READ_ONLY_ANNOTATIONS } from "./deps";
import type { ToolDeps } from "./deps";
import { listThreadsInputSchema } from "./inputs";
import { failure, success } from "./result";
import { formatThreadsText } from "./text";

const PUBLIC_THREAD_TYPES: ReadonlySet<number> = new Set([
	CHANNEL_TYPE.announcementThread,
	CHANNEL_TYPE.publicThread,
]);

const archivedThreadsSchema = z.object({
	threads: z.array(threadViewSchema),
	hasMore: z.boolean(),
	nextBefore: z.string().nullable(),
});

const outputSchema = z.object({
	active: z.array(threadViewSchema).nullable(),
	archived: archivedThreadsSchema.nullable(),
});

type ArchivedThreads = z.infer<typeof archivedThreadsSchema>;

export function registerListThreadsTool(server: McpServer, { client, channelId }: ToolDeps): void {
	server.registerTool(
		"list_threads",
		{
			title: "List times channel threads",
			description:
				"List public threads of the configured Discord times channel. scope selects active threads, archived threads, or both. Archived threads are newest-archived first; to page, pass nextBefore as before. limit and before apply only to archived threads.",
			inputSchema: listThreadsInputSchema,
			outputSchema,
			annotations: READ_ONLY_ANNOTATIONS,
		},
		async ({ scope, before, limit }, context) => {
			try {
				const signal = context.mcpReq.signal;
				const includeActive = scope !== "archived";
				const includeArchived = scope !== "active";

				const [active, archived] = await Promise.all([
					includeActive ? listActiveThreads(client, channelId, signal) : null,
					includeArchived
						? listArchivedThreads(client, { channelId, before, limit }, signal)
						: null,
				]);

				return success({ active, archived }, formatListText(active, archived));
			} catch (error) {
				return failure(error);
			}
		},
	);
}

/**
 * Discord にはチャンネル単位のアクティブスレッド一覧がないので、ギルド全体の一覧を親チャンネルで絞り込む。
 */
async function listActiveThreads(
	client: DiscordClient,
	channelId: string,
	signal: AbortSignal,
): Promise<ThreadView[]> {
	const channel = await client.getChannel(channelId, signal);
	if (channel.guild_id === undefined) {
		throw new DiscordResponseError("The configured channel has no guild_id.");
	}

	const { threads } = await client.getActiveGuildThreads(channel.guild_id, signal);

	return threads
		.filter((thread) => thread.parent_id === channelId && PUBLIC_THREAD_TYPES.has(thread.type))
		.map(toThreadView);
}

async function listArchivedThreads(
	client: DiscordClient,
	{ channelId, before, limit }: { channelId: string; before: string | undefined; limit: number },
	signal: AbortSignal,
): Promise<ArchivedThreads> {
	const response = await client.getArchivedPublicThreads(channelId, { before, limit }, signal);
	const threads = response.threads.map(toThreadView);
	const lastThread = threads.at(-1);

	return {
		threads,
		hasMore: response.has_more,
		nextBefore: response.has_more && lastThread !== undefined ? lastThread.archiveTimestamp : null,
	};
}

function formatListText(active: ThreadView[] | null, archived: ArchivedThreads | null): string {
	const sections: string[] = [];

	if (active != null) {
		sections.push(`Active threads:\n${formatThreadsText(active)}`);
	}
	if (archived != null) {
		const more =
			archived.nextBefore == null
				? ""
				: `\nMore archived threads: pass before=${archived.nextBefore}`;
		sections.push(`Archived threads:\n${formatThreadsText(archived.threads)}${more}`);
	}

	return sections.join("\n\n");
}
