import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { messageViewSchema, sortChronologically, toMessageView } from "../discord/format";
import { READ_ONLY_ANNOTATIONS } from "./deps";
import type { ToolDeps } from "./deps";
import { getMessagesInputSchema, toMessageCursor } from "./inputs";
import { failure, success } from "./result";
import { formatMessagesText } from "./text";

const outputSchema = z.object({
	messages: z.array(messageViewSchema),
});

export function registerGetMessagesTool(server: McpServer, { client, channelId }: ToolDeps): void {
	server.registerTool(
		"get_messages",
		{
			title: "Get times channel messages",
			description:
				"Read messages from the configured Discord times channel, oldest first. Without a cursor it returns the latest messages. To page back, pass the oldest returned message ID as before. Specify at most one of before, after, or around.",
			inputSchema: getMessagesInputSchema,
			outputSchema,
			annotations: READ_ONLY_ANNOTATIONS,
		},
		async (input, context) => {
			try {
				const messages = await client.getMessages(
					channelId,
					{ limit: input.limit, cursor: toMessageCursor(input) },
					context.mcpReq.signal,
				);
				const views = sortChronologically(messages).map(toMessageView);

				return success({ messages: views }, formatMessagesText(views));
			} catch (error) {
				return failure(error);
			}
		},
	);
}
