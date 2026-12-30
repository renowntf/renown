// What the control room reads about trades: the newest ones, or one merc's.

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
	reversal: AdminTradeReversal | null;
	/** The trade this one took back. */
	reverses: string | null;
	status: AdminTradeStatus;
}

export interface AdminTrades {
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
		? { gives: parseTradeStacks(value.gives), id, name: words(value.name) ?? id }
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
		reversal: parseReversal(value.reversal),
		reverses: words(value.reverses),
		status,
	};
}

export function parseAdminTrades(value: unknown): AdminTrades | null {
	return isRecord(value) && Array.isArray(value.trades)
		? {
				rules: parseTradeRules(value.rules),
				trades: parsedList(value.trades, parseAdminTrade),
			}
		: null;
}
