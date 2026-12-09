import { z } from "zod";

import type { MessageCursor } from "../discord/client";
import { snowflakeSchema } from "../discord/types";

const pageLimitSchema = z
	.number()
	.int()
	.min(1)
	.max(100)
	.default(50)
	.describe("Number of items to return (1-100, default 50).");

const messagePageShape = {
	limit: pageLimitSchema,
	before: snowflakeSchema.optional().describe("Return messages before this message ID."),
	after: snowflakeSchema.optional().describe("Return messages after this message ID."),
	around: snowflakeSchema.optional().describe("Return messages around this message ID."),
};

type MessagePageInput = {
	before?: string | undefined;
	after?: string | undefined;
	around?: string | undefined;
};

function hasAtMostOneCursor(input: MessagePageInput): boolean {
	const cursors = [input.before, input.after, input.around].filter((value) => value !== undefined);

	return cursors.length <= 1;
}

const CURSOR_CONFLICT_MESSAGE = "Specify at most one of before, after, or around.";

export const getMessagesInputSchema = z
	.object(messagePageShape)
	.refine(hasAtMostOneCursor, { message: CURSOR_CONFLICT_MESSAGE });

export const getThreadMessagesInputSchema = z
	.object({
		threadId: snowflakeSchema.describe("ID of a thread under the configured channel."),
		...messagePageShape,
	})
	.refine(hasAtMostOneCursor, { message: CURSOR_CONFLICT_MESSAGE });

export const getMessageInputSchema = z.object({
	messageId: snowflakeSchema.describe("ID of a message in the configured channel."),
});

export const listThreadsInputSchema = z.object({
	scope: z
		.enum(["active", "archived", "both"])
		.default("both")
		.describe("Which public threads to list: active, archived, or both (default)."),
	before: z.iso
		.datetime({ offset: true })
		.optional()
		.describe("For archived threads, return threads archived before this ISO 8601 timestamp."),
	limit: pageLimitSchema.describe(
		"Maximum number of archived threads to return (1-100, default 50).",
	),
});

export function toMessageCursor(input: MessagePageInput): MessageCursor | undefined {
	if (input.before !== undefined) {
		return { kind: "before", messageId: input.before };
	}
	if (input.after !== undefined) {
		return { kind: "after", messageId: input.after };
	}
	if (input.around !== undefined) {
		return { kind: "around", messageId: input.around };
	}

	return undefined;
}
