import type { DiscordClient } from "./client";
import { DiscordResponseError, ThreadScopeError } from "./errors";
import { CHANNEL_TYPE, threadChannelSchema } from "./types";
import type { DiscordThreadChannel } from "./types";

const THREAD_CHANNEL_TYPES: ReadonlySet<number> = new Set([
	CHANNEL_TYPE.announcementThread,
	CHANNEL_TYPE.publicThread,
	CHANNEL_TYPE.privateThread,
]);

/**
 * 任意のスレッド ID を受け取る tool から、設定したチャンネル以外を読ませないための確認。
 * 本文を取得する前に、スレッドであることと親チャンネルが一致することを確かめる。
 */
export async function getThreadInChannel(
	client: DiscordClient,
	{ channelId, threadId }: { channelId: string; threadId: string },
	signal: AbortSignal,
): Promise<DiscordThreadChannel> {
	const channel = await client.getChannel(threadId, signal);

	if (!THREAD_CHANNEL_TYPES.has(channel.type)) {
		throw new ThreadScopeError("The requested channel is not a thread.");
	}
	if (channel.parent_id !== channelId) {
		throw new ThreadScopeError("The requested thread does not belong to the configured channel.");
	}

	const result = threadChannelSchema.safeParse(channel);
	if (!result.success) {
		throw new DiscordResponseError("Discord thread response lacked thread fields.", {
			cause: result.error,
		});
	}

	return result.data;
}
