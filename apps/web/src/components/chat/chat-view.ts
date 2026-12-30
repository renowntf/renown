// What the chat panel works out from the API's answers, with no React in
// it: the list of lines as events change it, who may write, the words of the
// live counts. chat-view.test.ts checks each.

import {
	CHAT_EMOTE_GROUPS,
	CHAT_EMOTES,
	CHAT_REMOVED_QUOTE,
	type ChatEmote,
	type ChatLine,
	type ChatMe,
	type ChatMute,
	type ChatToken,
	chatMuteActive,
	chatTokens,
	isChatEmote,
	type LiveCounts,
} from "@renown/game-data";

/** Lines kept on the page; the oldest go first. */
export const CHAT_LINES_KEPT = 1000;
/** Two lines of one merc this close together share one name row. */
const RUN_MS = 5 * 60_000;

/**
 * The list with some lines added: each id once (the newer copy wins),
 * oldest first, at most `CHAT_LINES_KEPT`. Ids sort by time.
 */
export function mergeChatLines(
	current: readonly ChatLine[],
	incoming: readonly ChatLine[]
): ChatLine[] {
	if (incoming.length === 0) {
		return [...current];
	}
	const byId = new Map(current.map((line) => [line.id, line]));
	for (const line of incoming) {
		byId.set(line.id, line);
	}
	return [...byId.values()]
		.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
		.slice(-CHAT_LINES_KEPT);
}

/**
 * The list without a removed line, and without its words in the replies to
 * it. The same list when neither was there.
 */
export function withoutChatLine(
	current: readonly ChatLine[],
	id: string
): readonly ChatLine[] {
	if (!current.some((line) => line.id === id || line.replyTo?.id === id)) {
		return current;
	}
	return current
		.filter((line) => line.id !== id)
		.map((line) =>
			line.replyTo?.id === id
				? { ...line, replyTo: { ...line.replyTo, quote: CHAT_REMOVED_QUOTE } }
				: line
		);
}

/**
 * The list once the newest page is read again. That page is the truth about
 * its own stretch: a line that is not on it was removed. What the reader
 * sees change while the read is on its way still counts, and older lines stay
 * only when no gap opened between them and the page.
 */
export function newestChatLines({
	before,
	current,
	hadOlder,
	page,
	pageHasOlder,
}: {
	/** The lines when the read was asked for. */
	before: readonly ChatLine[];
	/** The lines now that the answer is in. */
	current: readonly ChatLine[];
	/** The list had older lines to load. */
	hadOlder: boolean;
	/** The newest page as the API answered it, oldest first. */
	page: readonly ChatLine[];
	pageHasOlder: boolean;
}): { hasOlder: boolean; lines: ChatLine[] } {
	const asked = new Set(before.map((line) => line.id));
	const shown = new Set(current.map((line) => line.id));
	const oldest = before[0]?.id;
	const newest = before.at(-1)?.id;
	const start = page[0]?.id;
	const joinedAt =
		pageHasOlder &&
		start !== undefined &&
		newest !== undefined &&
		newest >= start
			? start
			: null;
	const older =
		joinedAt === null ? [] : current.filter((line) => line.id < joinedAt);
	const pushed = current.filter(
		(line) => !asked.has(line.id) && (oldest === undefined || line.id > oldest)
	);
	// A line taken off while the read was on its way stays off.
	const read = page.filter((line) => !asked.has(line.id) || shown.has(line.id));
	return {
		hasOlder: older.length > 0 ? hadOlder : pageHasOlder,
		lines: mergeChatLines([...older, ...pushed], read),
	};
}

/**
 * How many lines of a list read again the reader has not seen: those that
 * came after the last line they had, by other mercs.
 */
export function missedChatLines({
	before,
	current,
	lines,
	steamId,
}: {
	/** The lines when the read was asked for. */
	before: readonly ChatLine[];
	/** The lines when the answer came. Those that arrived meanwhile were
	 * counted as they came. */
	current: readonly ChatLine[];
	/** The list with the answer in it. */
	lines: readonly ChatLine[];
	/** The reader. */
	steamId: string | null;
}): number {
	const had = new Set(current.map((line) => line.id));
	const last = before.at(-1)?.id ?? "";
	return lines.filter(
		(line) => line.id > last && !had.has(line.id) && !isOwnLine(line, steamId)
	).length;
}

/** True when this merc wrote the line. */
export function isOwnLine(line: ChatLine, steamId: string | null): boolean {
	return steamId !== null && line.author?.steamId === steamId;
}

/**
 * What stays in the field once the line `sent` was taken: the words typed
 * while it was on its way.
 */
export function leftAfterSend(sent: string, now: string): string {
	return now.startsWith(sent) ? now.slice(sent.length).trimStart() : now;
}

/** True when a link's query asks for the open chat (`/?chat=open`). */
export function asksForChat(search: string): boolean {
	return new URLSearchParams(search).get("chat") === "open";
}

/** The address without that question, once the chat is open. */
export function withoutChatAsk({
	hash,
	pathname,
	search,
}: Pick<Location, "hash" | "pathname" | "search">): string {
	const query = new URLSearchParams(search);
	query.delete("chat");
	const rest = query.toString();
	return `${pathname}${rest ? `?${rest}` : ""}${hash}`;
}

/** A line cut into text, emotes and mentions, for drawing each as it is. */
export function chatLineParts(text: string): ChatToken[] {
	return chatTokens(text, isChatEmote);
}

/**
 * The emote picker's groups, in order. The season pass group lists only the
 * emotes the merc claimed, and a group with none is left out.
 */
export function pickerGroups(
	passEmotes: readonly string[]
): { emotes: ChatEmote[]; id: string; label: string }[] {
	return CHAT_EMOTE_GROUPS.map(({ id, label }) => ({
		emotes: CHAT_EMOTES.filter(
			(emote) =>
				emote.group === id &&
				(id !== "season-pass" || passEmotes.includes(emote.name))
		),
		id,
		label,
	})).filter((group) => group.emotes.length > 0);
}

/** True when the line continues the one before: same merc, same source, soon after. */
export function continuesRun(
	before: ChatLine | undefined,
	line: ChatLine
): boolean {
	return (
		before !== undefined &&
		before.kind === "player" &&
		line.kind === "player" &&
		line.replyTo === null &&
		before.author?.steamId === line.author?.steamId &&
		JSON.stringify(before.source) === JSON.stringify(line.source) &&
		Date.parse(line.at) - Date.parse(before.at) < RUN_MS
	);
}

export type ComposerState =
	/** Still loading, or the chat could not be read. */
	| { kind: "off" }
	| { kind: "guest" }
	| { kind: "no-steam" }
	| { kind: "muted"; mute: ChatMute }
	| { kind: "ready" };

/** What the composer shows for this reader now. */
export function composerState(
	me: ChatMe | null,
	ready: boolean,
	now: number
): ComposerState {
	if (!ready) {
		return { kind: "off" };
	}
	if (!me) {
		return { kind: "guest" };
	}
	if (!me.canPost) {
		return { kind: "no-steam" };
	}
	return me.mute && chatMuteActive(me.mute, now)
		? { kind: "muted", mute: me.mute }
		: { kind: "ready" };
}

/** Whole seconds until `until` (ms), never below 0. */
export function secondsLeft(until: number, now: number): number {
	return Math.max(0, Math.ceil((until - now) / 1000));
}

export interface LiveCountChip {
	id: "queued" | "playing" | "inChat";
	label: string;
	title: string;
	value: number;
}

/** The three numbers of the live counts strip, in order. */
export function liveCountChips(counts: LiveCounts): LiveCountChip[] {
	const servers = counts.servers.length;
	return [
		{
			id: "queued",
			label: "queuing",
			title: `${counts.queued} ${counts.queued === 1 ? "merc waits" : "mercs wait"} in the queue`,
			value: counts.queued,
		},
		{
			id: "playing",
			label: "playing",
			title: `${counts.playing} ${counts.playing === 1 ? "merc plays" : "mercs play"} on ${servers} live ${servers === 1 ? "server" : "servers"}`,
			value: counts.playing,
		},
		{
			id: "inChat",
			label: "in chat",
			title: `${counts.inChat} ${counts.inChat === 1 ? "merc has" : "mercs have"} the chat open`,
			value: counts.inChat,
		},
	];
}

/** A picture address the page may load: https only. */
export function safeAvatar(url: string | null | undefined): string | null {
	return typeof url === "string" && url.startsWith("https://") ? url : null;
}

/** A system line's link when it is a page of this site, else null. */
export function siteLink(link: string | null | undefined): string | null {
	return typeof link === "string" &&
		link.startsWith("/") &&
		!link.startsWith("//") &&
		!link.includes("\\")
		? link
		: null;
}

/** True when the line names this merc or answers one of their lines. */
export function namesMerc(line: ChatLine, steamId: string | null): boolean {
	return steamId !== null && line.mentions.includes(steamId);
}

/** The first letter of a name, for a merc with no picture. */
export function nameInitial(name: string): string {
	return (Array.from(name.trim())[0] ?? "?").toUpperCase();
}
