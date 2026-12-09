import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { vi } from "vitest";

import type { Env } from "../env";
import worker from "../index";

const TEAM_DOMAIN = "https://team.cloudflareaccess.com";
const POLICY_AUD = "test-access-audience";
export const BOT_TOKEN = "test-only-discord-bot-token";
export const CHANNEL_ID = "100000000000000001";
export const GUILD_ID = "900000000000000001";

export const TEST_ENV: Env = {
	TEAM_DOMAIN,
	POLICY_AUD,
	DISCORD_BOT_TOKEN: BOT_TOKEN,
	DISCORD_CHANNEL_ID: CHANNEL_ID,
};

const PROTOCOL_VERSION = "2026-07-28";
const KEY_ID = "test-key";
const JWKS_URL = `${TEAM_DOMAIN}/cdn-cgi/access/certs`;
const DISCORD_API_PREFIX = "https://discord.com/api/v10";
type IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

const WORKER_HOST = "discord-times-mcp.example.workers.dev";

export type AccessKeys = {
	jwks: { keys: Record<string, unknown>[] };
	sign: (options?: { audience?: string; expiresAt?: number }) => Promise<string>;
};

export async function createAccessKeys(): Promise<AccessKeys> {
	const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
	const jwks = {
		keys: [{ ...(await exportJWK(publicKey)), alg: "RS256", kid: KEY_ID, use: "sig" }],
	};

	async function sign(options: { audience?: string; expiresAt?: number } = {}): Promise<string> {
		const now = Math.floor(Date.now() / 1_000);

		return await new SignJWT({ type: "app" })
			.setProtectedHeader({ alg: "RS256", kid: KEY_ID })
			.setIssuer(TEAM_DOMAIN)
			.setAudience(options.audience ?? POLICY_AUD)
			.setIssuedAt(now)
			.setNotBefore(now - 1)
			.setExpirationTime(options.expiresAt ?? now + 300)
			.sign(privateKey);
	}

	return { jwks, sign };
}

export type DiscordCall = {
	url: URL;
	method: string | undefined;
	cache: string | undefined;
	redirect: string | undefined;
	headers: Headers;
};

export type DiscordHandler = (url: URL) => Response | Promise<Response>;

/**
 * JWKS と Discord API だけに応答する fetch のモック。それ以外への通信はテストの失敗として扱う。
 */
export function mockFetch(
	keys: AccessKeys,
	discord: DiscordHandler,
): { discordCalls: DiscordCall[] } {
	const discordCalls: DiscordCall[] = [];

	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = urlOf(input);

		if (url === JWKS_URL) {
			return Response.json(keys.jwks);
		}
		if (url.startsWith(`${DISCORD_API_PREFIX}/`)) {
			discordCalls.push({
				url: new URL(url),
				method: init?.method,
				cache: init?.cache,
				redirect: init?.redirect,
				headers: new Headers(init?.headers),
			});

			return await discord(new URL(url));
		}

		throw new Error(`Unexpected fetch: ${url}`);
	});

	return { discordCalls };
}

export function discordPath(url: URL): string {
	return url.pathname.slice("/api/v10".length);
}

export async function callWorker(request: IncomingRequest, env: Env = TEST_ENV): Promise<Response> {
	const context = createExecutionContext();
	const response = await worker.fetch(request, env, context);
	await waitOnExecutionContext(context);

	return response;
}

export function mcpRequest({
	method,
	params,
	assertion,
}: {
	method: string;
	params: Record<string, unknown>;
	assertion?: string;
}): IncomingRequest {
	const headers = new Headers({
		Accept: "application/json, text/event-stream",
		"Content-Type": "application/json",
		"Mcp-Method": method,
		"MCP-Protocol-Version": PROTOCOL_VERSION,
		// テストで直接組み立てた Request には Host が付かないので、Workers が受け取るときと同じ値を入れる
		Host: WORKER_HOST,
	});
	if (assertion !== undefined) {
		headers.set("Cf-Access-Jwt-Assertion", assertion);
	}
	if (method === "tools/call" && typeof params["name"] === "string") {
		headers.set("Mcp-Name", params["name"]);
	}

	return new Request<unknown, IncomingRequestCfProperties>(`https://${WORKER_HOST}/mcp`, {
		method: "POST",
		headers,
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method,
			params: {
				...params,
				_meta: {
					"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		}),
	});
}

export type ToolCallResult = {
	isError?: boolean;
	content: { type: string; text: string }[];
	structuredContent?: Record<string, unknown>;
};

export async function callTool(
	keys: AccessKeys,
	name: string,
	args: Record<string, unknown>,
): Promise<ToolCallResult> {
	const request = mcpRequest({
		method: "tools/call",
		params: { name, arguments: args },
		assertion: await keys.sign(),
	});
	const response = await callWorker(request);
	const body: { result?: ToolCallResult; error?: unknown } = await response.json();

	if (body.result === undefined) {
		throw new Error(`tools/call returned no result: ${JSON.stringify(body)}`);
	}

	return body.result;
}

export function textOf(result: ToolCallResult): string {
	return result.content.map((block) => block.text).join("\n");
}

function urlOf(input: RequestInfo | URL): string {
	if (input instanceof Request) {
		return input.url;
	}

	return input instanceof URL ? input.href : input;
}
