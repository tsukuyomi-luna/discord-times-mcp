import { z } from "zod";

import { MESSAGE_REFERENCE_TYPE } from "./types";
import type { DiscordBaseMessage, DiscordThreadChannel } from "./types";

export const messageViewSchema = z.object({
	id: z.string(),
	author: z.object({
		id: z.string(),
		username: z.string(),
		globalName: z.string().nullable(),
		bot: z.boolean(),
	}),
	content: z.string(),
	timestamp: z.string(),
	editedTimestamp: z.string().nullable(),
	attachments: z.array(
		z.object({
			filename: z.string(),
			url: z.string(),
			contentType: z.string().nullable(),
			size: z.number(),
		}),
	),
	embeds: z.array(
		z.object({
			title: z.string().nullable(),
			url: z.string().nullable(),
			description: z.string().nullable(),
		}),
	),
	reactions: z.array(z.object({ emoji: z.string(), count: z.number() })),
	replyToMessageId: z.string().nullable(),
	thread: z.object({ id: z.string(), name: z.string() }).nullable(),
});

export const threadViewSchema = z.object({
	id: z.string(),
	name: z.string(),
	archived: z.boolean(),
	locked: z.boolean(),
	messageCount: z.number().nullable(),
	lastMessageId: z.string().nullable(),
	createdAt: z.string().nullable(),
	archiveTimestamp: z.string(),
});

export type MessageView = z.infer<typeof messageViewSchema>;
export type ThreadView = z.infer<typeof threadViewSchema>;

export function toMessageView(message: DiscordBaseMessage): MessageView {
	return {
		id: message.id,
		author: {
			id: message.author.id,
			username: message.author.username,
			globalName: message.author.global_name ?? null,
			bot: message.author.bot,
		},
		content: message.content,
		timestamp: message.timestamp,
		editedTimestamp: message.edited_timestamp,
		attachments: message.attachments.map((attachment) => ({
			filename: attachment.filename,
			url: attachment.url,
			contentType: attachment.content_type ?? null,
			size: attachment.size,
		})),
		embeds: message.embeds.map((embed) => ({
			title: embed.title ?? null,
			url: embed.url ?? null,
			description: embed.description ?? null,
		})),
		reactions: (message.reactions ?? []).map((reaction) => ({
			emoji: formatEmoji(reaction.emoji),
			count: reaction.count,
		})),
		replyToMessageId: getReplyTarget(message)?.messageId ?? null,
		thread:
			message.thread === undefined ? null : { id: message.thread.id, name: message.thread.name },
	};
}

export function toThreadView(thread: DiscordThreadChannel): ThreadView {
	return {
		id: thread.id,
		name: thread.name,
		archived: thread.thread_metadata.archived,
		locked: thread.thread_metadata.locked,
		messageCount: thread.message_count ?? null,
		lastMessageId: thread.last_message_id ?? null,
		createdAt: thread.thread_metadata.create_timestamp ?? null,
		archiveTimestamp: thread.thread_metadata.archive_timestamp,
	};
}

export type ReplyTarget = {
	messageId: string;
	channelId: string;
};

/**
 * 転送（forward）も message_reference を持つが、返信ではないので返信先として扱わない。
 * channel_id が省略された参照は同じチャンネル内のメッセージを指す。
 */
export function getReplyTarget(message: DiscordBaseMessage): ReplyTarget | undefined {
	const reference = message.message_reference;
	if (reference?.message_id === undefined || reference.type === MESSAGE_REFERENCE_TYPE.forward) {
		return undefined;
	}

	return {
		messageId: reference.message_id,
		channelId: reference.channel_id ?? message.channel_id,
	};
}

export function sortChronologically<T extends { id: string }>(messages: readonly T[]): T[] {
	return messages.toSorted((left, right) => compareSnowflakes(left.id, right.id));
}

function compareSnowflakes(left: string, right: string): number {
	const difference = BigInt(left) - BigInt(right);
	if (difference === 0n) {
		return 0;
	}

	return difference < 0n ? -1 : 1;
}

function formatEmoji(emoji: { id: string | null; name: string | null }): string {
	if (emoji.id == null) {
		return emoji.name ?? "";
	}

	// 削除されたカスタム絵文字は name が null になるので ID で表す
	return `:${emoji.name ?? emoji.id}:`;
}
