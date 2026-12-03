// Global chat: one feed for the website and every Renown game server, like
// the TF2 community chat of old. Each line says where it came from ("Web" or
// the server's name), and who wrote it, with their badges. System lines (a
// mission cleared, a new record, a server going live) share the feed in
// their own style; chat-system.ts lists them.
//
// API: GET /api/renown/chat (the last `CHAT_PAGE_SIZE` lines, `?before=<id>`
// for older ones), POST /api/renown/chat (signed-in Steam mercs only), and
// the topic `chat` on the event stream (events.ts) for each new line. Game
// servers post `!g` lines and hold one long poll for the rest.
//
// Text is plain text, stored and shown as text, never HTML. This file
// imports only `TfClassId`, so the API and the site keep the same copy.

import type { TfClassId } from "./live-match";

/** The longest line, in characters, after cleaning. */
export const CHAT_TEXT_MAX = 300;
/** Lines are removed this long after they were written. */
export const CHAT_KEEP_DAYS = 14;
/** Lines served when the chat opens, and per older page. */
export const CHAT_PAGE_SIZE = 200;
/** A merc may post at most `lines` per `windowMs`, in every window. */
export const CHAT_RATE_LIMITS = [
	{ lines: 1, windowMs: 2000 },
	{ lines: 6, windowMs: 30_000 },
] as const;
export const CHAT_NAME_MAX = 32;
export const CHAT_REASON_MAX = 200;
/** The longest mute an admin can give, in minutes (30 days); longer is a ban. */
export const CHAT_MUTE_MAX_MINUTES = 43_200;
/** How much of the line a reply quotes. */
export const CHAT_QUOTE_MAX = 80;
/** Mentions per line that notify; more are shown but tell nobody. */
export const CHAT_MENTIONS_MAX = 3;

export const CHAT_REPORT_REASONS = [
	"spam",
	"abuse",
	"slur",
	"cheating",
	"other",
] as const;
export type ChatReportReason = (typeof CHAT_REPORT_REASONS)[number];

export type ChatRole = "admin" | "mod";

/** What the merc shows next to their name, worked out when they post. */
export interface ChatBadges {
	/** The class of their last match. */
	classId: TfClassId | null;
	/** Their Collector level, for the seal; null below level 1. */
	collectorLevel: number | null;
	/** "In game on <server>" while they play. */
	inGame: { label: string; serverId: string } | null;
	/** Their career level. */
	level: number | null;
	role: ChatRole | null;
	/** The highest title they earned. */
	title: string | null;
}

export type ChatSource =
	| { kind: "web" }
	| {
			/** The class they were on in game. */
			classId: TfClassId | null;
			kind: "server";
			label: string;
			map: string;
			serverId: string;
	  };

export interface ChatAuthor {
	avatar: string | null;
	name: string;
	steamId: string;
}

export interface ChatReply {
	id: string;
	name: string;
	/** The start of the line replied to. */
	quote: string;
}

export interface ChatLine {
	/** ISO time. */
	at: string;
	/** Null for a system line. */
	author: ChatAuthor | null;
	badges: ChatBadges | null;
	id: string;
	kind: "player" | "system";
	/** Steam IDs of the mercs the line mentions. */
	mentions: string[];
	replyTo: ChatReply | null;
	source: ChatSource;
	/** Set on a system line: what happened, and where the site links it. */
	system: { event: string; link: string | null } | null;
	text: string;
}

export interface ChatMute {
	by: string;
	reason: string;
	/** ISO end; null is a ban. */
	until: string | null;
}

/** The reader's own standing, for the composer. Null for a guest. */
export interface ChatMe {
	/** True when the signed-in account has a Steam ID: only they post. */
	canPost: boolean;
	handle: string;
	moderator: boolean;
	mute: ChatMute | null;
	steamId: string | null;
}

export interface ChatAnswer {
	hasOlder: boolean;
	lines: ChatLine[];
	me: ChatMe | null;
}

/** The answer to a post: the line, or why not. */
export type ChatPostRefusal =
	| { error: string; reason: "guest" | "no-steam" | "invalid" }
	| { error: string; reason: "muted"; mute: ChatMute }
	| { error: string; reason: "rate"; retryAfterSeconds: number };

// TF2 colour bytes (\x07RRGGBB, \x08RRGGBBAA) and the colour tags chat
// plugins use ({red}, {#ff0000}).
// Built from strings: a control character in a regex literal is easy to miss.
const COLOR_BYTES = new RegExp(
	"\\u0007[0-9A-Fa-f]{6}|\\u0008[0-9A-Fa-f]{8}",
	"g"
);
const COLOR_TAGS =
	/\{(?:default|teamcolor|red|blue|green|lightgreen|olive|gold|orange|yellow|white|gray|grey|purple|lime|#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?)\}/gi;
// Control characters except the line break, and invisible or direction
// changing marks that hide or reverse text.
const CONTROL = new RegExp(
	"[\\u0000-\\u0009\\u000B-\\u001F\\u007F-\\u009F]",
	"g"
);
const INVISIBLE = new RegExp(
	"[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF]",
	"g"
);

/**
 * A line as it is stored: colour codes and control characters out, line
 * breaks kept (at most one empty line in a row), spaces trimmed.
 */
export function cleanChatText(raw: string): string {
	return raw
		.replace(/\r\n?/g, "\n")
		.replace(COLOR_BYTES, "")
		.replace(COLOR_TAGS, "")
		.replace(CONTROL, "")
		.replace(INVISIBLE, "")
		.split("\n")
		.map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/** Characters as a reader counts them (an emoji is one). */
export function chatLength(text: string): number {
	return Array.from(text).length;
}

/** Why a cleaned line cannot be posted, or null when it can. */
export function chatTextProblem(text: string): string | null {
	const length = chatLength(text);
	if (length === 0) {
		return "Write something first";
	}
	return length > CHAT_TEXT_MAX
		? `Keep it to ${CHAT_TEXT_MAX} characters`
		: null;
}

/** The handle a name is mentioned by: "@ExampleGray" for "Example Gray". */
export function chatHandle(name: string): string {
	return name
		.normalize("NFKD")
		.replace(/[^A-Za-z0-9_.-]/g, "")
		.slice(0, CHAT_NAME_MAX);
}

const TOKEN = /(:[a-z0-9_]{2,24}:)|(@[A-Za-z0-9_.-]{2,32})/g;

export type ChatToken =
	| { kind: "text"; text: string }
	| { kind: "emote"; name: string }
	| { handle: string; kind: "mention" };

/**
 * A line cut into text, emotes (only the names `isEmote` knows) and
 * mentions, for the site to draw each as what it is. Links stay text.
 */
export function chatTokens(
	text: string,
	isEmote: (name: string) => boolean
): ChatToken[] {
	const tokens: ChatToken[] = [];
	let last = 0;
	const push = (piece: string) => {
		const before = tokens.at(-1);
		if (before?.kind === "text") {
			before.text += piece;
		} else if (piece) {
			tokens.push({ kind: "text", text: piece });
		}
	};
	for (const match of text.matchAll(TOKEN)) {
		const start = match.index ?? 0;
		push(text.slice(last, start));
		const [whole, emote, mention] = match;
		const name = emote?.slice(1, -1);
		if (name && isEmote(name)) {
			tokens.push({ kind: "emote", name });
		} else if (mention && (start === 0 || /\s/.test(text[start - 1] ?? ""))) {
			tokens.push({ handle: mention.slice(1), kind: "mention" });
		} else {
			push(whole);
		}
		last = start + whole.length;
	}
	push(text.slice(last));
	return tokens;
}

/** The handles a line mentions, lower case, without repeats. */
export function chatMentionHandles(text: string): string[] {
	const handles = chatTokens(text, () => false).flatMap((token) =>
		token.kind === "mention" ? [token.handle.toLowerCase()] : []
	);
	return [...new Set(handles)];
}

/** The start of a line, for a reply's quote. */
export function chatQuote(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim();
	const chars = Array.from(flat);
	return chars.length > CHAT_QUOTE_MAX
		? `${chars.slice(0, CHAT_QUOTE_MAX - 3).join("")}...`
		: flat;
}

/** "Web" or the server's name, as the line's tag shows it. */
export function chatSourceTag(source: ChatSource): string {
	return source.kind === "web" ? "Web" : source.label;
}
