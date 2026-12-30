import { createHash } from "node:crypto";
import {
	normalizeStacks,
	parseTradeGoods,
	type TradeRules,
	type TradeStack,
} from "@renown/game-data";
import type { Collection, Db } from "mongodb";

import { safeCollection } from "./safe-db";

// Trades as the API keeps them (docs/internal/trading.mdx):
//
// - `renown_trades`: one document per offer, live trade or reversal, with
//   what each side gives and how far the swap is;
// - `renown_trade_history`: two rows per finished swap, one for each merc;
// - `renown_trade_rules`: the rules Admin sets (`rules`) and the count of
//   offers made (`offers`);
// - `renown_trade_rules_log`: every change of the rules, never rewritten;
// - `renown_trade_seen`: when a merc was last at the trading post, and under
//   which name others find them;
// - `renown_trade_choices`: who a merc blocked, and whether their backpack is
//   private;
// - `renown_trade_counts`: how often a merc did something in this hour;
// - `renown_trade_reports`: trades a merc reported, with what was written;
// - `renown_trade_views`: which of the staff read the words of a report.
//
// What a merc has in open trades is on their bar wallet (wallet-trades.ts).

export const TRADES = "renown_trades";
export const TRADE_HISTORY = "renown_trade_history";
export const TRADE_RULES = "renown_trade_rules";
export const TRADE_RULES_LOG = "renown_trade_rules_log";
export const TRADE_SEEN = "renown_trade_seen";
export const TRADE_CHOICES = "renown_trade_choices";
export const TRADE_COUNTS = "renown_trade_counts";
export const TRADE_REPORTS = "renown_trade_reports";
export const TRADE_VIEWS = "renown_trade_views";

const DAY_MS = 86_400_000;
/** How long a closed trade and its two history rows are kept. */
const TRADE_KEEP_DAYS = 365;
/** How long what the two mercs wrote stays after a trade closed. */
const WORDS_KEEP_DAYS = 30;

/** When a row made or closed at `at` may go. */
export function keptUntil(at: Date): Date {
	return new Date(at.getTime() + TRADE_KEEP_DAYS * DAY_MS);
}

/** The fields every trade gets as it closes. */
export function closing(
	at: Date
): Pick<StoredTrade, "closedAt" | "keepUntil" | "wordsUntil"> {
	return {
		closedAt: at,
		keepUntil: keptUntil(at),
		wordsUntil: new Date(at.getTime() + WORDS_KEEP_DAYS * DAY_MS),
	};
}

/** `a` sent the offer, opened the live trade or gives first; `b` answers. */
export type TradeSide = "a" | "b";

export type TradeStatus =
	| "accepted"
	| "cancelled"
	| "complete"
	| "countered"
	| "declined"
	| "expired"
	| "failed"
	| "open"
	/** Both agreed; the swap is being made (drive-trade.ts). */
	| "settling"
	/** A live trade the other merc has not come to yet. */
	| "waiting";

/** Where a swap is. Null until both sides agreed. */
export type TradePhase = "done" | "give" | "take" | "undo";

/** Why something cannot be put down or a swap cannot go through. */
export type TradeProblemCode =
	/** That item is in a swap that is not finished. */
	| "busy"
	| "daily-bars"
	/** That merc got all the bars one can get in a day. */
	| "daily-bars-in"
	| "daily-trades"
	/** The other merc has no room for that many heads. */
	| "full"
	/** That merc gave a lot away today, and this trade did not wait. */
	| "gave-much"
	| "not-held"
	| "not-tradable"
	/** That merc has as many open offers as one can have. */
	| "open-offers"
	/** The merc it goes to has that item already. */
	| "owned"
	| "too-many";

export interface TradeProblem {
	code: TradeProblemCode;
	itemId: string | null;
	/** The merc whose side it is about. */
	side: TradeSide;
}

export interface StoredChatLine {
	at: Date;
	/** The Steam id of who said it; null for a line of the counter. */
	by: string | null;
	id: string;
	text: string;
}

export interface StoredLiveSide {
	confirmed: boolean;
	/** At the counter as far as the API knows. */
	present: boolean;
	ready: boolean;
	/** Ready waits until here after the other side changed. */
	readyFrom: Date | null;
	seenAt: Date | null;
}

export interface StoredLive {
	a: StoredLiveSide;
	b: StoredLiveSide;
	/** What the two mercs said. Nothing is ever dropped from it. */
	chat: StoredChatLine[];
	/** What the counter said: who came, who changed their side. */
	system?: StoredChatLine[];
	/** The revision the items last changed at. */
	termsRev: number;
}

export interface StoredReversal {
	at: Date;
	by: { id: string; name: string };
	/** Why it did not go through, in words for staff. */
	failure: string | null;
	/** Counts the tries; the swap back is `<trade id>-r<n>`. */
	n: number;
	reason: string;
	state: "done" | "failed" | "running";
}

/** The rules a swap is held to, as they were when both agreed. */
export interface StoredTradeLimits
	extends Pick<TradeRules, "dailyBars" | "dailyBarsIn" | "dailyTrades"> {
	/** Worth a merc may give away in a day without a wait. Null for a trade
	 * that waited, or while the rules ask for no wait. */
	gapBars: number | null;
}

export interface StoredTrade {
	_id: string;
	a: string;
	aGives: TradeStack[];
	b: string;
	bGives: TradeStack[];
	closedAt: Date | null;
	/** The offer this one answers. */
	counterOf: string | null;
	/** The offer that answered this one. */
	counteredBy: string | null;
	createdAt: Date;
	expiresAt: Date;
	failure: TradeProblem | null;
	hash: string;
	/** The row deletes itself after this. Set as the trade closes. */
	keepUntil?: Date;
	kind: "live" | "offer" | "reversal";
	/** The daily limits at the moment both agreed. None for a reversal. */
	limits: StoredTradeLimits | null;
	live: StoredLive | null;
	members: string[];
	message: string;
	/** Why it ended, in words for the player. */
	note: string | null;
	number: number;
	phase: TradePhase | null;
	rev: number;
	reversal: StoredReversal | null;
	/** The trade a reversal takes back. */
	reverses: string | null;
	settlingAt: Date | null;
	status: TradeStatus;
	/** A big or one-sided offer cannot be accepted before this. */
	waitsUntil?: Date | null;
	/** What the two mercs wrote is cleared after this. */
	wordsUntil?: Date | null;
}

/** One merc's row of a finished swap. */
export interface StoredTradeHistory {
	/** `<trade id>:<steam id>` */
	_id: string;
	at: Date;
	gave: TradeStack[];
	got: TradeStack[];
	keepUntil?: Date;
	partner: string;
	partnerName: string;
	reversal: boolean;
	steamId: string;
	tradeId: string;
}

export function tradesOf(db: Db): Collection<StoredTrade> {
	return safeCollection<StoredTrade>(db, TRADES);
}

/** A refusal in words for the player. */
export interface TradeRefusal {
	error: string;
	status: 400 | 403 | 409 | 429 | 503;
}

export function refusal(
	error: string,
	status: TradeRefusal["status"] = 409
): TradeRefusal {
	return { error, status };
}

export function isRefusal(value: unknown): value is TradeRefusal {
	return typeof value === "object" && value !== null && "error" in value;
}

/** Names exactly what both sides hand over. */
export function termsHash(
	terms: Pick<StoredTrade, "a" | "aGives" | "b" | "bGives">
): string {
	const side = (stacks: readonly TradeStack[]) =>
		normalizeStacks(stacks).map((stack) => [stack.itemId, stack.count]);
	return createHash("sha256")
		.update(
			JSON.stringify([terms.a, side(terms.aGives), terms.b, side(terms.bGives)])
		)
		.digest("base64url")
		.slice(0, 24);
}

export function otherSide(side: TradeSide): TradeSide {
	return side === "a" ? "b" : "a";
}

export function sideOf(
	trade: Pick<StoredTrade, "a" | "b">,
	steamId: string
): TradeSide | null {
	if (trade.a === steamId) {
		return "a";
	}
	return trade.b === steamId ? "b" : null;
}

export function givesOf(
	trade: Pick<StoredTrade, "aGives" | "bGives">,
	side: TradeSide
): TradeStack[] {
	return side === "a" ? trade.aGives : trade.bGives;
}

/** What a side comes to: bars, item ids and heads by id. */
export interface TradeGoodsTotals {
	bars: number;
	heads: Record<string, number>;
	items: string[];
}

export function totalsOf(stacks: readonly TradeStack[]): TradeGoodsTotals {
	const totals: TradeGoodsTotals = { bars: 0, heads: {}, items: [] };
	for (const stack of stacks) {
		const goods = parseTradeGoods(stack.itemId);
		if (goods?.kind === "bars") {
			totals.bars += stack.count;
		} else if (goods?.kind === "item") {
			totals.items.push(goods.item.id);
		} else if (goods?.kind === "head") {
			totals.heads[goods.headId] =
				(totals.heads[goods.headId] ?? 0) + stack.count;
		}
	}
	return totals;
}

export function hasHeads(totals: TradeGoodsTotals): boolean {
	return Object.keys(totals.heads).length > 0;
}

/** The UTC day a daily limit counts in. */
export function tradeDayOf(at: Date): string {
	return at.toISOString().slice(0, 10);
}
