import type { CallToolResult } from "@modelcontextprotocol/server";

import {
	DiscordHttpError,
	DiscordRateLimitError,
	DiscordRequestError,
	DiscordResponseError,
	ThreadScopeError,
} from "../discord/errors";

export function success(structuredContent: Record<string, unknown>, text: string): CallToolResult {
	return {
		content: [{ type: "text", text }],
		structuredContent,
	};
}

/**
 * tool 結果は MCP クライアントの会話に残るので、トークンや Discord の応答本文は含めず、
 * 利用者が次に何をすればよいか分かる文だけを返す。
 */
export function failure(error: unknown): CallToolResult {
	return {
		isError: true,
		content: [{ type: "text", text: describeError(error) }],
	};
}

function describeError(error: unknown): string {
	if (error instanceof ThreadScopeError) {
		return "The requested ID is not a thread under the configured channel, so it cannot be read.";
	}
	if (error instanceof DiscordRateLimitError) {
		return "Discord is rate limiting this bot. Try again later.";
	}
	if (error instanceof DiscordResponseError) {
		return "Discord returned an unexpected response.";
	}
	if (error instanceof DiscordRequestError) {
		return "Could not reach Discord. Try again later.";
	}
	if (error instanceof DiscordHttpError) {
		return describeHttpStatus(error.status);
	}

	throw error;
}

function describeHttpStatus(status: number): string {
	if (status === 401) {
		return "Discord rejected the bot token. Check the DISCORD_BOT_TOKEN secret.";
	}
	if (status === 403) {
		return "The bot is not allowed to read this. Check that it can view the channel and read message history.";
	}
	if (status === 404) {
		return "The requested message, thread, or channel was not found.";
	}
	if (status >= 500) {
		return "Discord is temporarily unavailable. Try again later.";
	}

	return `Discord request failed (HTTP ${status}).`;
}
