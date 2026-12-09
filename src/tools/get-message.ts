import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { DiscordClient } from "../discord/client";
import { DiscordHttpError } from "../discord/errors";
import { getReplyTarget, messageViewSchema, toMessageView } from "../discord/format";
import type { DiscordBaseMessage, DiscordMessage } from "../discord/types";
import { READ_ONLY_ANNOTATIONS } from "./deps";
import type { ToolDeps } from "./deps";
import { getMessageInputSchema } from "./inputs";
import { failure, success } from "./result";
import { formatMessageText } from "./text";

const outputSchema = z.object({
	message: messageViewSchema,
	replyTo: messageViewSchema.nullable(),
});

export function registerGetMessageTool(server: McpServer, { client, channelId }: ToolDeps): void {
	server.registerTool(
		"get_message",
		{
			title: "Get one times channel message",
			description:
				"Read one message from the configured Discord times channel by ID. If it is a reply, the replied-to message is included as replyTo when it is in the same channel and still exists.",
			inputSchema: getMessageInputSchema,
			outputSchema,
			annotations: READ_ONLY_ANNOTATIONS,
		},
		async ({ messageId }, context) => {
			try {
				const signal = context.mcpReq.signal;
				const message = await client.getMessage(channelId, messageId, signal);
				const replyTo = await findReplyTarget({ client, channelId, message, signal });

				const messageView = toMessageView(message);
				const replyToView = replyTo == null ? null : toMessageView(replyTo);

				const texts = [formatMessageText(messageView)];
				if (replyToView != null) {
					texts.push(`Replied-to message:\n${formatMessageText(replyToView)}`);
				}

				return success({ message: messageView, replyTo: replyToView }, texts.join("\n\n"));
			} catch (error) {
				return failure(error);
			}
		},
	);
}

/**
 * Discord は返信先を referenced_message として同梱することが多いので、それを優先し、
 * 無いときだけ同じチャンネルの返信先を1回取得する。他チャンネルの参照は読まない。
 */
async function findReplyTarget({
	client,
	channelId,
	message,
	signal,
}: {
	client: DiscordClient;
	channelId: string;
	message: DiscordMessage;
	signal: AbortSignal;
}): Promise<DiscordBaseMessage | null> {
	const target = getReplyTarget(message);
	if (target === undefined || target.channelId !== channelId) {
		return null;
	}

	if (message.referenced_message != null) {
		return message.referenced_message;
	}

	try {
		return await client.getMessage(channelId, target.messageId, signal);
	} catch (error) {
		if (error instanceof DiscordHttpError && error.status === 404) {
			return null;
		}

		throw error;
	}
}
