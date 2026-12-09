import { z } from "zod";

import { snowflakeSchema } from "./discord/types";

export type Env = {
	TEAM_DOMAIN?: string;
	POLICY_AUD?: string;
	DISCORD_BOT_TOKEN?: string;
	DISCORD_CHANNEL_ID?: string;
};

export type DiscordConfig = {
	botToken: string;
	channelId: string;
};

class ConfigError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "ConfigError";
	}
}

const discordEnvSchema = z.object({
	DISCORD_BOT_TOKEN: z.string().trim().min(1),
	DISCORD_CHANNEL_ID: snowflakeSchema,
});

export function parseDiscordConfig(env: Env): DiscordConfig {
	const result = discordEnvSchema.safeParse(env);

	if (!result.success) {
		const keys = result.error.issues.map((issue) => issue.path.join("."));
		throw new ConfigError(`Invalid Discord configuration: ${keys.join(", ")}.`);
	}

	return {
		botToken: result.data.DISCORD_BOT_TOKEN,
		channelId: result.data.DISCORD_CHANNEL_ID,
	};
}
