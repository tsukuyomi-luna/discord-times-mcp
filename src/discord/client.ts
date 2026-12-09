import type { z } from "zod";

import packageJson from "../../package.json" with { type: "json" };
import {
	DiscordHttpError,
	DiscordRateLimitError,
	DiscordRequestError,
	DiscordResponseError,
} from "./errors";
import {
	activeThreadListSchema,
	archivedThreadListSchema,
	channelSchema,
	messageListSchema,
	messageSchema,
} from "./types";
import type {
	DiscordActiveThreadList,
	DiscordArchivedThreadList,
	DiscordChannel,
	DiscordMessage,
} from "./types";

const DISCORD_API_BASE_URL = "https://discord.com/api/v10";
const USER_AGENT = `DiscordBot (https://github.com/tsukuyomi-luna/discord-times-mcp, ${packageJson.version})`;

/**
 * Worker の1リクエストを長く止めないための上限。Discord の per-route 制限は通常数秒以内に解けるので、
 * それより長い待機を求められたら待たずに失敗させて、呼び出し側に後で再試行させる。
 */
const MAX_RATE_LIMIT_WAIT_MS = 5_000;

export type MessageCursor = {
	kind: "before" | "after" | "around";
	messageId: string;
};

type MessagesQuery = {
	limit: number;
	cursor: MessageCursor | undefined;
};

type ArchivedThreadsQuery = {
	limit: number;
	before: string | undefined;
};

export type DiscordClient = {
	getChannel(channelId: string, signal: AbortSignal): Promise<DiscordChannel>;
	getMessages(
		channelId: string,
		query: MessagesQuery,
		signal: AbortSignal,
	): Promise<DiscordMessage[]>;
	getMessage(channelId: string, messageId: string, signal: AbortSignal): Promise<DiscordMessage>;
	getActiveGuildThreads(guildId: string, signal: AbortSignal): Promise<DiscordActiveThreadList>;
	getArchivedPublicThreads(
		channelId: string,
		query: ArchivedThreadsQuery,
		signal: AbortSignal,
	): Promise<DiscordArchivedThreadList>;
};

export type DiscordClientOptions = {
	botToken: string;
	fetch: typeof fetch;
	sleep: (milliseconds: number) => Promise<void>;
};

export function createDiscordClient({
	botToken,
	fetch,
	sleep,
}: DiscordClientOptions): DiscordClient {
	async function send(url: URL, signal: AbortSignal): Promise<Response> {
		try {
			return await fetch(url, {
				method: "GET",
				headers: {
					Authorization: `Bot ${botToken}`,
					"User-Agent": USER_AGENT,
				},
				cache: "no-store",
				redirect: "manual",
				signal,
			});
		} catch (error) {
			throw new DiscordRequestError("Discord request could not be sent.", { cause: error });
		}
	}

	async function get<T>(
		path: string,
		searchParams: Record<string, string>,
		schema: z.ZodType<T>,
		signal: AbortSignal,
	): Promise<T> {
		const url = new URL(`${DISCORD_API_BASE_URL}${path}`);
		for (const [key, value] of Object.entries(searchParams)) {
			url.searchParams.set(key, value);
		}

		let response = await send(url, signal);

		if (response.status === 429) {
			const waitMs = await readRetryAfterMs(response);
			await sleep(waitMs);

			response = await send(url, signal);
			if (response.status === 429) {
				await response.body?.cancel();
				throw new DiscordRateLimitError("Discord rate limit persisted after one retry.");
			}
		}

		if (!response.ok) {
			await response.body?.cancel();
			throw new DiscordHttpError(response.status);
		}

		return await parseBody(response, schema);
	}

	return {
		getChannel(channelId, signal) {
			return get(`/channels/${channelId}`, {}, channelSchema, signal);
		},

		getMessages(channelId, { limit, cursor }, signal) {
			const searchParams: Record<string, string> = { limit: String(limit) };
			if (cursor !== undefined) {
				searchParams[cursor.kind] = cursor.messageId;
			}

			return get(`/channels/${channelId}/messages`, searchParams, messageListSchema, signal);
		},

		getMessage(channelId, messageId, signal) {
			return get(`/channels/${channelId}/messages/${messageId}`, {}, messageSchema, signal);
		},

		getActiveGuildThreads(guildId, signal) {
			return get(`/guilds/${guildId}/threads/active`, {}, activeThreadListSchema, signal);
		},

		getArchivedPublicThreads(channelId, { limit, before }, signal) {
			const searchParams: Record<string, string> = { limit: String(limit) };
			if (before !== undefined) {
				searchParams["before"] = before;
			}

			return get(
				`/channels/${channelId}/threads/archived/public`,
				searchParams,
				archivedThreadListSchema,
				signal,
			);
		},
	};
}

async function readRetryAfterMs(response: Response): Promise<number> {
	const seconds = (await readRetryAfterFromBody(response)) ?? readRetryAfterFromHeader(response);

	if (seconds === undefined) {
		throw new DiscordRateLimitError("Discord rate limit response had no usable retry_after.");
	}

	const milliseconds = Math.ceil(seconds * 1_000);
	if (milliseconds > MAX_RATE_LIMIT_WAIT_MS) {
		throw new DiscordRateLimitError(
			`Discord asked to wait ${milliseconds} ms, which exceeds the limit.`,
		);
	}

	return milliseconds;
}

async function readRetryAfterFromBody(response: Response): Promise<number | undefined> {
	let body: unknown;
	try {
		body = await response.json();
	} catch {
		// Cloudflare 側の 429 などは JSON を返さないので、Retry-After ヘッダーを見る
		return undefined;
	}

	if (typeof body !== "object" || body == null || !("retry_after" in body)) {
		return undefined;
	}

	return toRetryAfterSeconds(body.retry_after);
}

function readRetryAfterFromHeader(response: Response): number | undefined {
	const header = response.headers.get("Retry-After");
	if (header == null || header.trim() === "") {
		return undefined;
	}

	return toRetryAfterSeconds(Number(header));
}

function toRetryAfterSeconds(value: unknown): number | undefined {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
		return undefined;
	}

	return value;
}

async function parseBody<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
	let body: unknown;
	try {
		body = await response.json();
	} catch (error) {
		throw new DiscordResponseError("Discord response was not JSON.", { cause: error });
	}

	const result = schema.safeParse(body);
	if (!result.success) {
		throw new DiscordResponseError("Discord response did not match the expected shape.", {
			cause: result.error,
		});
	}

	return result.data;
}
