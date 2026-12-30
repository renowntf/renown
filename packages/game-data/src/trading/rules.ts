// The rules Admin sets for trading, with the defaults a new Renown starts on.

import { cosmeticItem, silentNoisemaker } from "../cosmetics";
import { isRecord } from "../lib/numbers";
import { HEAD_SIZE_RULES, robotHeadKind } from "../robot-heads";
import { isTradableCosmetic, parseTradeGoods, type TradeGoods } from "./goods";
import type { TradeStack } from "./stacks";

export interface TradeRules {
	/** Australium bars can be traded. */
	bars: boolean;
	/** Catalog items that may not be traded. */
	blockedItems: readonly string[];
	/** A trade with a side worth this many bars waits (waitHours). */
	bigBars: number;
	/** Bars one merc may hand over in a day (UTC). */
	dailyBars: number;
	/** Bars one merc may get in a day (UTC). */
	dailyBarsIn: number;
	/** Trades one merc may finish in a day (UTC). */
	dailyTrades: number;
	/** Sides this many bars apart make a trade one-sided. It waits too. */
	gapBars: number;
	/** Robot heads can be traded. */
	heads: boolean;
	/** Mann Co. items can be traded. */
	items: boolean;
	/** Missions a merc clears before they can trade. */
	missions: number;
	/** Hours after a new sign-in before that browser can trade. */
	signInHours: number;
	/** Days after a Steam account is linked before it can trade. */
	steamDays: number;
	/** Hours a big or one-sided offer waits before it can be accepted. */
	waitHours: number;
}

/** The most each number in the rules may be set to. */
export const TRADE_RULE_LIMITS = {
	bigBars: 5000,
	blockedItems: 200,
	dailyBars: 5000,
	dailyBarsIn: 5000,
	dailyTrades: 200,
	gapBars: 5000,
	missions: 100,
	signInHours: 168,
	steamDays: 60,
	waitHours: 168,
} as const;

/** The rules that are a number. */
export type TradeRuleNumber = Exclude<
	keyof typeof TRADE_RULE_LIMITS,
	"blockedItems"
>;

export const DEFAULT_TRADE_RULES: TradeRules = {
	bars: true,
	bigBars: 100,
	blockedItems: [],
	dailyBars: 300,
	dailyBarsIn: 300,
	dailyTrades: 20,
	gapBars: 40,
	heads: true,
	items: true,
	missions: 3,
	signInHours: 24,
	steamDays: 7,
	waitHours: 24,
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
	const number = (key: TradeRuleNumber) =>
		limited(rules[key], TRADE_RULE_LIMITS[key], DEFAULT_TRADE_RULES[key]);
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
		bigBars: number("bigBars"),
		dailyBars: number("dailyBars"),
		dailyBarsIn: number("dailyBarsIn"),
		dailyTrades: number("dailyTrades"),
		gapBars: number("gapBars"),
		heads: flag(rules.heads, DEFAULT_TRADE_RULES.heads),
		items: flag(rules.items, DEFAULT_TRADE_RULES.items),
		missions: number("missions"),
		signInHours: number("signInHours"),
		steamDays: number("steamDays"),
		waitHours: number("waitHours"),
	};
}

/** Whether the rules let these goods trade. A Noise Maker without a sound does
 * not: nobody pays for one, in the Store or in a trade. */
export function rulesAllow(rules: TradeRules, goods: TradeGoods): boolean {
	switch (goods.kind) {
		case "bars":
			return rules.bars && rules.dailyBars > 0;
		case "item":
			return (
				rules.items &&
				!rules.blockedItems.includes(goods.item.id) &&
				!silentNoisemaker(goods.item)
			);
		default:
			return rules.heads;
	}
}

/** The id only when the rules let it trade today; tokens never do. */
export function tradableToday(rules: TradeRules, itemId: string): boolean {
	const goods = parseTradeGoods(itemId);
	return goods !== null && rulesAllow(rules, goods);
}

/** What a side is worth in bars: Store prices, and what heads melt into. */
export function tradeWorth(stacks: readonly TradeStack[]): number {
	return stacks.reduce((total, { count, itemId }) => {
		const goods = parseTradeGoods(itemId);
		switch (goods?.kind) {
			case "bars":
				return total + count;
			case "item": {
				const { source } = goods.item;
				return total + (source.kind === "bars" ? source.bars * count : 0);
			}
			case "head": {
				const kind = robotHeadKind(goods.headId);
				return total + (kind ? HEAD_SIZE_RULES[kind.size].meltBars * count : 0);
			}
			default:
				return total;
		}
	}, 0);
}

/** Whether one side gives far more than the other. */
export function isOneSided(
	rules: Pick<TradeRules, "gapBars">,
	first: readonly TradeStack[],
	second: readonly TradeStack[]
): boolean {
	const gap = Math.abs(tradeWorth(first) - tradeWorth(second));
	return gap > 0 && gap >= rules.gapBars;
}

/** How long an offer with these sides waits before it can be accepted. */
export function tradeWaitHours(
	rules: Pick<TradeRules, "bigBars" | "gapBars" | "waitHours">,
	first: readonly TradeStack[],
	second: readonly TradeStack[]
): number {
	const most = Math.max(tradeWorth(first), tradeWorth(second));
	return most >= rules.bigBars || isOneSided(rules, first, second)
		? rules.waitHours
		: 0;
}
