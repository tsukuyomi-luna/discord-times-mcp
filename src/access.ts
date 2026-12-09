import { createRemoteJWKSet, jwtVerify } from "jose";

import type { Env } from "./env";

type RemoteJwks = ReturnType<typeof createRemoteJWKSet>;

class AccessError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "AccessError";
	}
}

const ACCESS_ASSERTION_HEADER = "Cf-Access-Jwt-Assertion";
const ACCESS_HOST_SUFFIX = ".cloudflareaccess.com";

// createRemoteJWKSet は鍵をメモリに保持するので、isolate が生きている間は issuer ごとに使い回す
const jwksByIssuer = new Map<string, RemoteJwks>();

export async function verifyAccessRequest(request: Request, env: Env): Promise<void> {
	const assertion = request.headers.get(ACCESS_ASSERTION_HEADER);
	if (assertion == null || assertion === "") {
		throw new AccessError("Access assertion is missing.");
	}

	const audience = env.POLICY_AUD?.trim();
	if (audience === undefined || audience === "") {
		throw new AccessError("POLICY_AUD is not configured.");
	}

	const issuer = parseIssuer(env.TEAM_DOMAIN);

	await jwtVerify(assertion, getJwks(issuer), {
		algorithms: ["RS256"],
		issuer,
		audience,
		requiredClaims: ["exp"],
	});
}

function parseIssuer(teamDomain: string | undefined): string {
	if (teamDomain === undefined || !URL.canParse(teamDomain)) {
		throw new AccessError("TEAM_DOMAIN is not a URL.");
	}

	const url = new URL(teamDomain);
	const teamName = url.hostname.slice(0, -ACCESS_HOST_SUFFIX.length);

	const isTeamDomain =
		url.protocol === "https:" &&
		url.hostname.endsWith(ACCESS_HOST_SUFFIX) &&
		/^[a-z0-9-]+$/u.test(teamName) &&
		url.port === "" &&
		url.username === "" &&
		url.password === "" &&
		url.pathname === "/" &&
		url.search === "" &&
		url.hash === "";

	if (!isTeamDomain) {
		throw new AccessError("TEAM_DOMAIN must be https://<team>.cloudflareaccess.com.");
	}

	return url.origin;
}

function getJwks(issuer: string): RemoteJwks {
	const cached = jwksByIssuer.get(issuer);
	if (cached !== undefined) {
		return cached;
	}

	const jwks = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
	jwksByIssuer.set(issuer, jwks);

	return jwks;
}
