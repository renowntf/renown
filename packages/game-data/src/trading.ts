// Trading: what two mercs may swap, and the shapes the API answers with.
//
// Two ways to trade, as on Steam:
//   - a trade offer: sent now, answered whenever (accept, decline, counter);
//   - a live trade: both mercs at the counter, each fills a side, both ready
//     up, both confirm.
//
// The rules here are pure, so the API and the site decide the same way. The
// API is the only one that moves items: the site only asks. This file holds
// the swap itself; the limits, the items and stacks, the answer shapes and
// their readers are in trading/.

import { TRADE_MAX_STACKS } from "./trading/limits";
import { tradeKey, type TradeStack, type TradeTokens } from "./trading/stacks";

export * from "./trading/admin";
export * from "./trading/answers";
export * from "./trading/goods";
export * from "./trading/limits";
export * from "./trading/parse";
export * from "./trading/rules";
export * from "./trading/stacks";

export type TradeSideProblem = "not-held" | "not-tradable" | "too-many";

/** Why a merc cannot put these stacks on their side, or null when they can. */
export function checkTradeSide(
	stacks: readonly TradeStack[],
	tokens: TradeTokens
): TradeSideProblem | null {
	const totals = new Map<string, number>();
	for (const stack of stacks) {
		const key = tradeKey(stack.itemId);
		if (!(key && Number.isInteger(stack.count)) || stack.count < 1) {
			return "not-tradable";
		}
		totals.set(key, (totals.get(key) ?? 0) + stack.count);
	}
	if (totals.size > TRADE_MAX_STACKS) {
		return "too-many";
	}
	for (const [key, count] of totals) {
		if ((tokens[key] ?? 0) < count) {
			return "not-held";
		}
	}
	return null;
}

function move(
	from: Record<string, number>,
	to: Record<string, number>,
	stacks: readonly TradeStack[]
) {
	for (const stack of stacks) {
		const key = tradeKey(stack.itemId);
		if (!key) {
			continue;
		}
		const left = (from[key] ?? 0) - stack.count;
		if (left > 0) {
			from[key] = left;
		} else {
			delete from[key];
		}
		to[key] = (to[key] ?? 0) + stack.count;
	}
}

/**
 * Both inventories after the swap, or null when either side no longer holds
 * what it promised. The API moves things in steps of its own (its
 * trading/drive-trade.ts); this is the same result in one step, for the rest.
 */
export function settleTrade(
	first: TradeTokens,
	second: TradeTokens,
	firstGives: readonly TradeStack[],
	secondGives: readonly TradeStack[]
): { first: TradeTokens; second: TradeTokens } | null {
	if (
		checkTradeSide(firstGives, first) !== null ||
		checkTradeSide(secondGives, second) !== null ||
		firstGives.length + secondGives.length === 0
	) {
		return null;
	}
	const a = { ...first };
	const b = { ...second };
	move(a, b, firstGives);
	move(b, a, secondGives);
	return { first: a, second: b };
}
