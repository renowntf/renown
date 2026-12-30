// Moderation of the global chat (chat.ts): a merc reports a line, and admins
// (an account with the role `admin`) delete lines, mute for a time or ban
// from chat. Every admin action is kept in a log with who did it.
//
// API, admins only unless noted:
//   POST   /api/renown/chat/report            a signed-in Steam merc reports
//   DELETE /api/renown/chat/lines/:id         removes a line
//   GET    /api/renown/chat/mod               reports, mutes and the log
//   POST   /api/renown/chat/mod/mutes         mutes or bans a merc
//   DELETE /api/renown/chat/mod/mutes/:steamId  lifts it
//   POST   /api/renown/chat/mod/reports/:id/close  closes a report
//
// This file imports only chat.ts, so the API and the site keep one copy.

import {
	CHAT_MUTE_MAX_MINUTES,
	CHAT_REASON_MAX,
	CHAT_REPORT_REASONS,
	type ChatMute,
	type ChatRateLimits,
	type ChatReportReason,
	playerNameText,
} from "./chat";
import { parseChatMute } from "./chat-parse";
import { isRecord } from "./lib/numbers";

/** A merc may send at most this many reports per window. */
export const CHAT_REPORT_RATE_LIMITS: ChatRateLimits = [
	{ lines: 5, windowMs: 60_000 },
	{ lines: 20, windowMs: 3_600_000 },
];
/** A report is kept this long, closed or not. */
export const CHAT_REPORT_KEEP_DAYS = 30;
/** The staff log is kept this long. */
export const CHAT_MOD_LOG_KEEP_DAYS = 180;
/** Reports, mutes and log entries the staff view lists at most. */
export const CHAT_MOD_LIST_MAX = 100;

/** The lengths the mute sheet offers, in minutes, shortest first. */
export const CHAT_MUTE_PRESETS = [
	{ label: "10 minutes", minutes: 10 },
	{ label: "1 hour", minutes: 60 },
	{ label: "1 day", minutes: 1440 },
	{ label: "7 days", minutes: 10_080 },
	{ label: "30 days", minutes: CHAT_MUTE_MAX_MINUTES },
] as const;

export const CHAT_REPORT_REASON_LABELS: Readonly<
	Record<ChatReportReason, string>
> = {
	abuse: "Abuse or harassment",
	cheating: "Cheating talk",
	other: "Something else",
	slur: "Slur or hate",
	spam: "Spam",
};

/** The body of POST /api/renown/chat/report. */
export interface ChatReportRequest {
	lineId: string;
	/** A few words for the staff, optional. */
	note?: string;
	reason: ChatReportReason;
}

/** The body of POST /api/renown/chat/mod/mutes. */
export interface ChatMuteRequest {
	/** 1 to `CHAT_MUTE_MAX_MINUTES`; null is a ban from chat. */
	minutes: number | null;
	/** `at` of the standing that lasts longer and that this one replaces.
	 * Without it the API refuses to shorten a mute or a ban. */
	over?: string;
	reason: string;
	steamId: string;
}

/** Why a mute request cannot be taken, or null when it can. */
export function chatMuteProblem(
	minutes: number | null,
	reason: string
): string | null {
	if (
		minutes !== null &&
		!(
			Number.isInteger(minutes) &&
			minutes >= 1 &&
			minutes <= CHAT_MUTE_MAX_MINUTES
		)
	) {
		return `A mute lasts 1 to ${CHAT_MUTE_MAX_MINUTES} minutes. Longer is a ban.`;
	}
	const length = Array.from(reason.trim()).length;
	if (length === 0) {
		return "Give a reason: the merc sees it";
	}
	return length > CHAT_REASON_MAX
		? `Keep the reason to ${CHAT_REASON_MAX} characters`
		: null;
}

/** True while a mute holds; a ban (no end) always does. */
export function chatMuteActive(mute: ChatMute | null, now: number): boolean {
	if (!mute) {
		return false;
	}
	return mute.until === null || Date.parse(mute.until) > now;
}

/** "Muted for 3 h" or "Banned from chat", for the composer and the lists. */
export function chatMuteWords(mute: ChatMute, now: number): string {
	if (mute.until === null) {
		return "Banned from chat";
	}
	const minutes = Math.max(
		1,
		Math.ceil((Date.parse(mute.until) - now) / 60_000)
	);
	if (minutes < 60) {
		return `Muted for ${minutes} min`;
	}
	const hours = Math.ceil(minutes / 60);
	return hours < 48
		? `Muted for ${hours} h`
		: `Muted for ${Math.ceil(hours / 24)} days`;
}

/** The line a report or a log entry is about, as it was. */
export interface ChatModLine {
	/** ISO time the line was written. */
	at: string;
	id: string;
	/** Null for a system line. */
	name: string | null;
	steamId: string | null;
	text: string;
}

/** A report that waits for staff. Closed ones are in the log. */
export interface ChatReport {
	/** ISO time of the first report. */
	at: string;
	/** The reported line's id: one report per line. */
	id: string;
	line: ChatModLine;
	/** True while the line is still in the chat. */
	lineStanding: boolean;
	/** The newest note a reporter added. */
	note: string;
	reasons: ChatReportReason[];
	/** How many mercs reported the line. */
	reporters: number;
	/** The mute or ban the writer is under already; left out without one. */
	writer?: ChatStanding;
}

/** A mute or ban in force, as staff see it. */
export interface ChatStanding extends ChatMute {
	/** ISO time it was given. */
	at: string;
	name: string;
	steamId: string;
}

export const CHAT_MOD_ACTIONS = [
	"delete",
	"mute",
	"ban",
	"lift",
	"close_report",
] as const;
export type ChatModAction = (typeof CHAT_MOD_ACTIONS)[number];

export const CHAT_MOD_ACTION_LABELS: Readonly<Record<ChatModAction, string>> = {
	ban: "Banned",
	close_report: "Closed a report",
	delete: "Deleted a line",
	lift: "Lifted",
	mute: "Muted",
};

/** One staff action: who, when, what and on whom. */
export interface ChatModLogEntry {
	action: ChatModAction;
	at: string;
	by: { id: string; name: string };
	id: string;
	/** The deleted or reported line, when the action has one. */
	line: ChatModLine | null;
	/** The mute's length; null for a ban and for the other actions. */
	minutes: number | null;
	reason: string;
	/** The merc acted on, when the action has one. */
	target: { name: string; steamId: string } | null;
}

/** The answer of GET /api/renown/chat/mod. */
export interface ChatModAnswer {
	log: ChatModLogEntry[];
	mutes: ChatStanding[];
	reports: ChatReport[];
}

const str = (value: unknown): string | null =>
	typeof value === "string" ? value : null;

function parseModLine(value: unknown): ChatModLine | null {
	return isRecord(value) && str(value.id) && str(value.text) !== null
		? {
				at: str(value.at) ?? "",
				id: String(value.id),
				name: playerNameText(value.name),
				steamId: str(value.steamId),
				text: String(value.text),
			}
		: null;
}

function parseReport(value: unknown): ChatReport | null {
	const line = isRecord(value) ? parseModLine(value.line) : null;
	if (!(isRecord(value) && line && str(value.id))) {
		return null;
	}
	const writer = parseStanding(value.writer);
	return {
		at: str(value.at) ?? "",
		id: String(value.id),
		line,
		lineStanding: value.lineStanding === true,
		note: str(value.note) ?? "",
		reasons: Array.isArray(value.reasons)
			? CHAT_REPORT_REASONS.filter((reason) =>
					(value.reasons as unknown[]).includes(reason)
				)
			: [],
		reporters:
			typeof value.reporters === "number" ? Math.max(1, value.reporters) : 1,
		...(writer ? { writer } : {}),
	};
}

function parseStanding(value: unknown): ChatStanding | null {
	const mute = parseChatMute(value);
	return isRecord(value) && mute && str(value.steamId)
		? {
				...mute,
				at: str(value.at) ?? "",
				name: playerNameText(value.name) ?? String(value.steamId),
				steamId: String(value.steamId),
			}
		: null;
}

function parseLogEntry(value: unknown): ChatModLogEntry | null {
	if (
		!(
			isRecord(value) &&
			str(value.id) &&
			(CHAT_MOD_ACTIONS as readonly unknown[]).includes(value.action)
		)
	) {
		return null;
	}
	const by = isRecord(value.by) ? value.by : {};
	const target = isRecord(value.target) ? value.target : null;
	return {
		action: value.action as ChatModAction,
		at: str(value.at) ?? "",
		by: { id: str(by.id) ?? "", name: playerNameText(by.name) ?? "" },
		id: String(value.id),
		line: parseModLine(value.line),
		minutes: typeof value.minutes === "number" ? value.minutes : null,
		reason: str(value.reason) ?? "",
		target:
			target && str(target.steamId)
				? {
						name: playerNameText(target.name) ?? String(target.steamId),
						steamId: String(target.steamId),
					}
				: null,
	};
}

/** The mute or ban a refused mute would have shortened, or null when the
 * request was refused for something else. */
export function parseMuteRefusal(value: unknown): ChatStanding | null {
	return isRecord(value) ? parseStanding(value.standing) : null;
}

/** The staff view's answer, or null when it is not one. */
export function parseChatModAnswer(value: unknown): ChatModAnswer | null {
	if (
		!(
			isRecord(value) &&
			Array.isArray(value.reports) &&
			Array.isArray(value.mutes) &&
			Array.isArray(value.log)
		)
	) {
		return null;
	}
	return {
		log: value.log.flatMap((entry) => parseLogEntry(entry) ?? []),
		mutes: value.mutes.flatMap((entry) => parseStanding(entry) ?? []),
		reports: value.reports.flatMap((entry) => parseReport(entry) ?? []),
	};
}
