export class DiscordHttpError extends Error {
	readonly status: number;

	constructor(status: number, options?: ErrorOptions) {
		super(`Discord API responded with HTTP ${status}.`, options);
		this.name = "DiscordHttpError";
		this.status = status;
	}
}

export class DiscordRateLimitError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "DiscordRateLimitError";
	}
}

export class DiscordRequestError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "DiscordRequestError";
	}
}

export class DiscordResponseError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "DiscordResponseError";
	}
}

export class ThreadScopeError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "ThreadScopeError";
	}
}
