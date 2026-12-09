import type { MessageView, ThreadView } from "../discord/format";

export function formatMessagesText(messages: readonly MessageView[]): string {
	if (messages.length === 0) {
		return "No messages.";
	}

	return messages.map(formatMessageText).join("\n\n");
}

export function formatMessageText(message: MessageView): string {
	const lines = [`[${message.timestamp}] ${formatAuthor(message.author)} (message ${message.id})`];

	if (message.editedTimestamp != null) {
		lines.push(`edited: ${message.editedTimestamp}`);
	}
	if (message.replyToMessageId != null) {
		lines.push(`reply to: ${message.replyToMessageId}`);
	}
	if (message.content !== "") {
		lines.push(message.content);
	}

	for (const attachment of message.attachments) {
		const type = attachment.contentType ?? "unknown type";
		lines.push(
			`attachment: ${attachment.filename} (${type}, ${attachment.size} bytes) ${attachment.url}`,
		);
	}

	for (const embed of message.embeds) {
		const parts = [embed.title, embed.url, embed.description].filter((part) => part != null);
		if (parts.length > 0) {
			lines.push(`embed: ${parts.join(" | ")}`);
		}
	}

	if (message.reactions.length > 0) {
		const reactions = message.reactions.map((reaction) => `${reaction.emoji} ${reaction.count}`);
		lines.push(`reactions: ${reactions.join(", ")}`);
	}
	if (message.thread != null) {
		lines.push(`thread: ${message.thread.name} (${message.thread.id})`);
	}

	return lines.join("\n");
}

export function formatThreadsText(threads: readonly ThreadView[]): string {
	if (threads.length === 0) {
		return "No threads.";
	}

	return threads.map(formatThreadText).join("\n");
}

function formatThreadText(thread: ThreadView): string {
	const state = thread.archived ? `archived ${thread.archiveTimestamp}` : "active";
	const count = thread.messageCount == null ? "" : `, ${thread.messageCount} messages`;

	return `- ${thread.name} (thread ${thread.id}, ${state}${count})`;
}

function formatAuthor(author: MessageView["author"]): string {
	const name =
		author.globalName == null ? author.username : `${author.globalName} @${author.username}`;

	return author.bot ? `${name} [bot]` : name;
}
