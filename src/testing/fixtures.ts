import { CHANNEL_ID } from "./harness";

export function discordMessage(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		id: "200000000000000001",
		channel_id: CHANNEL_ID,
		type: 0,
		author: {
			id: "500000000000000001",
			username: "times_owner",
			global_name: "Times Owner",
			avatar: "avatar-hash",
		},
		content: "hello",
		timestamp: "2026-12-01T10:00:00.000000+00:00",
		edited_timestamp: null,
		attachments: [],
		embeds: [],
		mentions: [],
		pinned: false,
		...overrides,
	};
}

export function discordThread(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		id: "300000000000000001",
		type: 11,
		guild_id: "900000000000000001",
		parent_id: CHANNEL_ID,
		owner_id: "500000000000000001",
		name: "thread one",
		last_message_id: "200000000000000009",
		message_count: 3,
		thread_metadata: {
			archived: false,
			locked: false,
			auto_archive_duration: 1440,
			archive_timestamp: "2026-12-01T09:00:00.000000+00:00",
			create_timestamp: "2026-12-01T08:00:00.000000+00:00",
		},
		...overrides,
	};
}
