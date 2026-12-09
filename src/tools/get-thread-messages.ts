import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import {
	messageViewSchema,
	sortChronologically,
	threadViewSchema,
	toMessageView,
	toThreadView,
} from "../discord/format";
import { getThreadInChannel } from "../discord/thread-scope";
import { READ_ONLY_ANNOTATIONS } from "./deps";
import type { ToolDeps } from "./deps";
import { getThreadMessagesInputSchema, toMessageCursor } from "./inputs";
import { failure, success } from "./result";
import { formatMessagesText } from "./text";

const outputSchema = z.object({
	thread: threadViewSchema,
	messages: z.array(messageViewSchema),
});

export function registerGetThreadMessagesTool(
	server: McpServer,
	{ client, channelId }: ToolDeps,
): void {
	server.registerTool(
		"get_thread_messages",
		{
			title: "Get thread messages",
			description:
				"Read messages from a thread whose parent is the configured Discord times channel, oldest first. Threads under other channels are rejected. Paging works the same as get_messages.",
			inputSchema: getThreadMessagesInputSchema,
			outputSchema,
			annotations: READ_ONLY_ANNOTATIONS,
		},
		async (input, context) => {
			try {
				const signal = context.mcpReq.signal;
				const thread = await getThreadInChannel(
					client,
					{ channelId, threadId: input.threadId },
					signal,
				);
				const messages = await client.getMessages(
					thread.id,
					{ limit: input.limit, cursor: toMessageCursor(input) },
					signal,
				);

				const threadView = toThreadView(thread);
				const views = sortChronologically(messages).map(toMessageView);
				const text = `Thread: ${threadView.name} (${threadView.id})\n\n${formatMessagesText(views)}`;

				return success({ thread: threadView, messages: views }, text);
			} catch (error) {
				return failure(error);
			}
		},
	);
}
