// What the control room reads about trades: the newest ones, or one merc's,
// the last changes of the rules, and what mercs reported.

import { CHAT_REPORT_REASONS, type ChatReportReason } from "../chat";
import { isRecord } from "../lib/numbers";
import { oneOf, parsedList } from "../lib/parse";
import { parseTradeStacks } from "./parse";
import { parseTradeRules, type TradeRules } from "./rules";
import type { TradeStack } from "./stacks";

export const ADMIN_TRADE_KINDS = ["live", "offer", "reversal"] as const;
export type AdminTradeKind = (typeof ADMIN_TRADE_KINDS)[number];

export const ADMIN_TRADE_STATUSES = [
	"accepted",
	"cancelled",
	"complete",
	"countered",
	"declined",
	"expired",
	"failed",
	"open",
	/** Both agreed, the swap is being made. */
	"settling",
	"waiting",
] as const;
export type AdminTradeStatus = (typeof ADMIN_TRADE_STATUSES)[number];

/** The most trades one answer lists, and the most changes of the rules. */
export const ADMIN_TRADES_MAX = 50;
export const TRADE_CHANGES_MAX = 20;

/** The longest reason staff can give for taking a trade back. */
export const TRADE_REVERSAL_REASON_MAX = 200;

export interface AdminTradeSide {
	gives: readonly TradeStack[];
	id: string;
	name: string;
}

export interface AdminTradeReversal {
	at: string;
	by: string;
	/** Why it did not go through. */
	failure: string | null;
	reason: string;
	state: "done" | "failed" | "running";
}

export interface AdminTrade {
	a: AdminTradeSide;
	b: AdminTradeSide;
	closedAt: string | null;
	createdAt: string;
	id: string;
	kind: AdminTradeKind;
	note: string | null;
	/** One side gave a lot more than the other. */
	oneSided: boolean;
	reversal: AdminTradeReversal | null;
	/** The trade this one took back. */
	reverses: string | null;
	status: AdminTradeStatus;
}

/** One change of the trade rules. */
export interface TradeRulesChange {
	at: string;
	by: string;
	from: TradeRules;
	/** Counts up with every change. */
	rev: number;
	to: TradeRules;
}

/** A trade one of its mercs reported, without what was written. */
export interface AdminTradeReport {
	about: { id: string; name: string };
	at: string;
	by: { id: string; name: string };
	id: string;
	note: string;
	reason: ChatReportReason;
	tradeId: string;
}

/** A page of the reported trades. */
export interface AdminTradeReports {
	/** What the next page is asked with; null on the last one. */
	next: string | null;
	reports: AdminTradeReport[];
}

/** What was written in a reported trade. Each reading is logged. */
export interface AdminTradeWords {
	lines: readonly { at: string; by: string; text: string }[];
	/** The message of the offer. */
	message: { by: string; text: string } | null;
}

export interface AdminTrades {
	/** The newest changes of the rules, newest first. */
	changes: readonly TradeRulesChange[];
	rules: TradeRules;
	trades: readonly AdminTrade[];
}

/** Whether staff can take a trade back: it went through, and is not back. */
export function canReverseTrade(
	trade: Pick<AdminTrade, "kind" | "reversal" | "status">
): boolean {
	return (
		trade.kind !== "reversal" &&
		(trade.status === "accepted" || trade.status === "complete") &&
		(trade.reversal === null || trade.reversal.state === "failed")
	);
}

const words = (value: unknown): string | null =>
	typeof value === "string" && value ? value : null;

function parseSide(value: unknown): AdminTradeSide | null {
	const id = isRecord(value) ? words(value.id) : null;
	return isRecord(value) && id
		? {
				gives: parseTradeStacks(value.gives),
				id,
				name: words(value.name) ?? id,
			}
		: null;
}

function parseReversal(value: unknown): AdminTradeReversal | null {
	if (!isRecord(value)) {
		return null;
	}
	const at = words(value.at);
	const state = value.state;
	return at && (state === "done" || state === "failed" || state === "running")
		? {
				at,
				by: words(value.by) ?? "Staff",
				failure: words(value.failure),
				reason: words(value.reason) ?? "",
				state,
			}
		: null;
}

export function parseAdminTrade(value: unknown): AdminTrade | null {
	if (!isRecord(value)) {
		return null;
	}
	const a = parseSide(value.a);
	const b = parseSide(value.b);
	const id = words(value.id);
	const createdAt = words(value.createdAt);
	const kind = String(value.kind);
	const status = String(value.status);
	if (
		!(a && b && id && createdAt) ||
		!oneOf(ADMIN_TRADE_KINDS, kind) ||
		!oneOf(ADMIN_TRADE_STATUSES, status)
	) {
		return null;
	}
	return {
		a,
		b,
		closedAt: words(value.closedAt),
		createdAt,
		id,
		kind,
		note: words(value.note),
		oneSided: value.oneSided === true,
		reversal: parseReversal(value.reversal),
		reverses: words(value.reverses),
		status,
	};
}

function parseChange(value: unknown): TradeRulesChange | null {
	const at = isRecord(value) ? words(value.at) : null;
	return isRecord(value) && at && typeof value.rev === "number"
		? {
				at,
				by: words(value.by) ?? "Staff",
				from: parseTradeRules(value.from),
				rev: value.rev,
				to: parseTradeRules(value.to),
			}
		: null;
}

function parseNamed(value: unknown): { id: string; name: string } | null {
	const id = isRecord(value) ? words(value.id) : null;
	return isRecord(value) && id ? { id, name: words(value.name) ?? id } : null;
}

function parseReport(value: unknown): AdminTradeReport | null {
	if (!isRecord(value)) {
		return null;
	}
	const about = parseNamed(value.about);
	const by = parseNamed(value.by);
	const at = words(value.at);
	const id = words(value.id);
	const tradeId = words(value.tradeId);
	const reason = String(value.reason);
	return about &&
		by &&
		at &&
		id &&
		tradeId &&
		oneOf(CHAT_REPORT_REASONS, reason)
		? { about, at, by, id, note: words(value.note) ?? "", reason, tradeId }
		: null;
}

/** Reads GET /api/renown/admin/trades/reports. */
export function parseTradeReports(value: unknown): AdminTradeReports | null {
	return isRecord(value) && Array.isArray(value.reports)
		? {
				next: words(value.next),
				reports: parsedList(value.reports, parseReport),
			}
		: null;
}

/** Reads what was written in one reported trade. */
export function parseTradeWords(value: unknown): AdminTradeWords | null {
	if (!(isRecord(value) && Array.isArray(value.lines))) {
		return null;
	}
	const message = isRecord(value.message) ? value.message : null;
	const written = words(message?.text);
	return {
		lines: parsedList(value.lines, (line) => {
			const at = isRecord(line) ? words(line.at) : null;
			const text = isRecord(line) ? words(line.text) : null;
			return isRecord(line) && at && text
				? { at, by: words(line.by) ?? "A merc", text }
				: null;
		}),
		message: written
			? { by: words(message?.by) ?? "A merc", text: written }
			: null,
	};
}

export function parseAdminTrades(value: unknown): AdminTrades | null {
	return isRecord(value) && Array.isArray(value.trades)
		? {
				changes: parsedList(value.changes, parseChange),
				rules: parseTradeRules(value.rules),
				trades: parsedList(value.trades, parseAdminTrade),
			}
		: null;
}
