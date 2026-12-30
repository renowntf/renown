import { describe, expect, test } from "bun:test";
import {
	COSMETIC_CATALOG,
	DEFAULT_TRADE_RULES,
	isTradableCosmetic,
	TRADE_RULE_LIMITS,
} from "@renown/game-data";

import { rulesChangeWords, TRADE_NUMBER_WORDS } from "./trade-rule-words";

describe("The trade rules in words", () => {
	test("the form has every rule that is a number", () => {
		expect([
			...TRADE_NUMBER_WORDS.map(([key]) => String(key)),
			"blockedItems",
		].sort()).toEqual(Object.keys(TRADE_RULE_LIMITS).sort());
	});

	test("a change says what it moved, and nothing else", () => {
		const item = COSMETIC_CATALOG.find(isTradableCosmetic);
		if (!item) {
			throw new Error("nothing trades");
		}
		const from = DEFAULT_TRADE_RULES;
		const to = {
			...from,
			blockedItems: [item.id],
			dailyBars: 200,
			heads: false,
		};
		expect(rulesChangeWords({ from, to })).toEqual([
			"Robot heads: off",
			"Bars a merc can give in a day: 300 to 200",
			`No longer trades: ${item.name}`,
		]);
		expect(rulesChangeWords({ from: to, to: from })).toEqual([
			"Robot heads: on",
			"Bars a merc can give in a day: 200 to 300",
			`Trades again: ${item.name}`,
		]);
		expect(rulesChangeWords({ from, to: from })).toEqual([]);
	});
});
