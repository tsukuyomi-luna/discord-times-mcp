import { z } from "zod";

export const snowflakeSchema = z.string().regex(/^\d{17,20}$/u, "Expected a Discord snowflake ID.");

export const CHANNEL_TYPE = {
	announcementThread: 10,
	publicThread: 11,
	privateThread: 12,
} as const satisfies Record<string, number>;

export const MESSAGE_REFERENCE_TYPE = {
	forward: 1,
} as const satisfies Record<string, number>;

const userSchema = z.object({
	id: z.string(),
	username: z.string(),
	global_name: z.string().nullish(),
	// Discord は bot でないユーザーの bot を省略する
	bot: z.boolean().default(false),
});

const attachmentSchema = z.object({
	filename: z.string(),
	url: z.string(),
	content_type: z.string().optional(),
	size: z.number(),
});

const embedSchema = z.object({
	title: z.string().optional(),
	url: z.string().optional(),
	description: z.string().optional(),
});

const reactionSchema = z.object({
	count: z.number(),
	emoji: z.object({
		id: z.string().nullable(),
		name: z.string().nullable(),
	}),
});

const messageReferenceSchema = z.object({
	type: z.number().optional(),
	message_id: z.string().optional(),
	channel_id: z.string().optional(),
});

const baseMessageSchema = z.object({
	id: z.string(),
	channel_id: z.string(),
	author: userSchema,
	content: z.string(),
	timestamp: z.string(),
	edited_timestamp: z.string().nullable(),
	attachments: z.array(attachmentSchema),
	embeds: z.array(embedSchema),
	reactions: z.array(reactionSchema).optional(),
	message_reference: messageReferenceSchema.optional(),
	thread: z.object({ id: z.string(), name: z.string() }).optional(),
});

// referenced_message の中の referenced_message は使わないので1段だけ読む
export const messageSchema = baseMessageSchema.extend({
	referenced_message: baseMessageSchema.nullish(),
});

export const messageListSchema = z.array(messageSchema);

const threadMetadataSchema = z.object({
	archived: z.boolean(),
	locked: z.boolean(),
	archive_timestamp: z.string(),
	create_timestamp: z.string().nullish(),
});

// スレッドかどうかは取得後に type で判断するので、スレッド固有の項目は省略可能として受け取る
export const channelSchema = z.object({
	id: z.string(),
	type: z.number(),
	guild_id: z.string().optional(),
	parent_id: z.string().nullish(),
	name: z.string().nullish(),
	last_message_id: z.string().nullish(),
	message_count: z.number().optional(),
	thread_metadata: threadMetadataSchema.optional(),
});

export const threadChannelSchema = z.object({
	id: z.string(),
	type: z.number(),
	parent_id: z.string(),
	name: z.string(),
	last_message_id: z.string().nullish(),
	message_count: z.number().optional(),
	thread_metadata: threadMetadataSchema,
});

export const activeThreadListSchema = z.object({
	threads: z.array(threadChannelSchema),
});

export const archivedThreadListSchema = z.object({
	threads: z.array(threadChannelSchema),
	has_more: z.boolean(),
});

export type DiscordMessage = z.infer<typeof messageSchema>;
export type DiscordBaseMessage = z.infer<typeof baseMessageSchema>;
export type DiscordChannel = z.infer<typeof channelSchema>;
export type DiscordThreadChannel = z.infer<typeof threadChannelSchema>;
export type DiscordActiveThreadList = z.infer<typeof activeThreadListSchema>;
export type DiscordArchivedThreadList = z.infer<typeof archivedThreadListSchema>;
