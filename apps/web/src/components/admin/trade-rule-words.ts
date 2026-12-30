// The trade rules in words: the fields of the form on the Trades page, and
// what one change of them did.

import {
	cosmeticItem,
	type TradeRuleNumber,
	type TradeRules,
	type TradeRulesChange,
} from "@renown/game-data";

export const TRADE_KIND_WORDS = [
	["bars", "Australium bars"],
	["items", "Mann Co. items"],
	["heads", "Robot heads"],
] as const satisfies readonly (readonly [keyof TradeRules, string])[];

export const TRADE_NUMBER_WORDS = [
	["dailyBars", "Bars a merc can give in a day"],
	["dailyBarsIn", "Bars a merc can get in a day"],
	["dailyTrades", "Trades a merc can make in a day"],
	["missions", "Missions to clear before trading"],
	["steamDays", "Days to wait after linking Steam"],
	["signInHours", "Hours to wait after a new sign-in"],
	["bigBars", "Bars that make a trade large"],
	["gapBars", "Bars between the sides that make it one-sided"],
	["waitHours", "Hours a large or one-sided offer waits"],
] as const satisfies readonly (readonly [TradeRuleNumber, string])[];

const itemNames = (ids: readonly string[]) =>
	ids.map((id) => cosmeticItem(id)?.name ?? id).join(", ");

/** Each rule a change moved, one line for each. */
export function rulesChangeWords({
	from,
	to,
}: Pick<TradeRulesChange, "from" | "to">): string[] {
	const stopped = to.blockedItems.filter(
		(id) => !from.blockedItems.includes(id)
	);
	const freed = from.blockedItems.filter((id) => !to.blockedItems.includes(id));
	return [
		...TRADE_KIND_WORDS.flatMap(([key, label]) =>
			from[key] === to[key] ? [] : [`${label}: ${to[key] ? "on" : "off"}`]
		),
		...TRADE_NUMBER_WORDS.flatMap(([key, label]) =>
			from[key] === to[key] ? [] : [`${label}: ${from[key]} to ${to[key]}`]
		),
		...(stopped.length > 0 ? [`No longer trades: ${itemNames(stopped)}`] : []),
		...(freed.length > 0 ? [`Trades again: ${itemNames(freed)}`] : []),
	];
}
