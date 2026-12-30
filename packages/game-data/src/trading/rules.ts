// The rules Admin sets for trading, with the defaults a new Renown starts on.

import { cosmeticItem } from "../cosmetics";
import { isRecord } from "../lib/numbers";
import { isTradableCosmetic, parseTradeGoods, type TradeGoods } from "./goods";

export interface TradeRules {
	/** Australium bars can be traded. */
	bars: boolean;
	/** Catalog items that may not be traded. */
	blockedItems: readonly string[];
	/** Bars one merc may hand over in a day (UTC). */
	dailyBars: number;
	/** Trades one merc may finish in a day (UTC). */
	dailyTrades: number;
	/** Robot heads can be traded. */
	heads: boolean;
	/** Mann Co. items can be traded. */
	items: boolean;
	/** Missions a merc clears before they can trade. */
	missions: number;
}

/** The most each number in the rules may be set to. */
export const TRADE_RULE_LIMITS = {
	blockedItems: 200,
	dailyBars: 5000,
	dailyTrades: 200,
	missions: 100,
} as const;

export const DEFAULT_TRADE_RULES: TradeRules = {
	bars: true,
	blockedItems: [],
	dailyBars: 300,
	dailyTrades: 20,
	heads: true,
	items: true,
	missions: 3,
};

function limited(value: unknown, most: number, fallback: number): number {
	return typeof value === "number" && Number.isInteger(value) && value >= 0
		? Math.min(most, value)
		: fallback;
}

/** Rules as stored or sent. A missing or wrong field reads as its default. */
export function parseTradeRules(value: unknown): TradeRules {
	const rules = isRecord(value) ? value : {};
	const flag = (found: unknown, fallback: boolean) =>
		typeof found === "boolean" ? found : fallback;
	const blocked = Array.isArray(rules.blockedItems) ? rules.blockedItems : [];
	return {
		bars: flag(rules.bars, DEFAULT_TRADE_RULES.bars),
		blockedItems: [
			...new Set(
				blocked.filter((id): id is string => {
					const item = cosmeticItem(id);
					return item !== undefined && isTradableCosmetic(item);
				})
			),
		].slice(0, TRADE_RULE_LIMITS.blockedItems),
		dailyBars: limited(
			rules.dailyBars,
			TRADE_RULE_LIMITS.dailyBars,
			DEFAULT_TRADE_RULES.dailyBars
		),
		dailyTrades: limited(
			rules.dailyTrades,
			TRADE_RULE_LIMITS.dailyTrades,
			DEFAULT_TRADE_RULES.dailyTrades
		),
		heads: flag(rules.heads, DEFAULT_TRADE_RULES.heads),
		items: flag(rules.items, DEFAULT_TRADE_RULES.items),
		missions: limited(
			rules.missions,
			TRADE_RULE_LIMITS.missions,
			DEFAULT_TRADE_RULES.missions
		),
	};
}

/** Whether the rules let these goods trade. */
export function rulesAllow(rules: TradeRules, goods: TradeGoods): boolean {
	switch (goods.kind) {
		case "bars":
			return rules.bars && rules.dailyBars > 0;
		case "item":
			return rules.items && !rules.blockedItems.includes(goods.item.id);
		default:
			return rules.heads;
	}
}

/** The id only when the rules let it trade today; tokens never do. */
export function tradableToday(rules: TradeRules, itemId: string): boolean {
	const goods = parseTradeGoods(itemId);
	return goods !== null && rulesAllow(rules, goods);
}
