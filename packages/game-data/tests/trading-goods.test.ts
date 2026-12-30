import { describe, expect, test } from "bun:test";
import {
	canReverseTrade,
	checkTradeSide,
	COSMETIC_CATALOG,
	DEFAULT_TRADE_RULES,
	headCap,
	isTradableCosmetic,
	parseAdminTrades,
	parseTradeGoods,
	parseTradeRules,
	ROBOT_HEAD_KINDS,
	settleTrade,
	TRADE_BARS_ID,
	TRADE_RULE_LIMITS,
	tradeHeadOf,
	tradeItemOf,
	tradeStackWords,
} from "../src/index";

// Which goods trade, the rules staff set, and how goods read. Example data.

const SOLD = COSMETIC_CATALOG.filter(isTradableCosmetic);
const [item] = SOLD;
const [head] = ROBOT_HEAD_KINDS;
if (!(item && head)) {
	throw new Error("The catalog is empty");
}
const ITEM = tradeItemOf(item.id);
const HEAD = tradeHeadOf(head.id);

describe("what trades", () => {
	test("only items sold for bars, and never a taunt or a title", () => {
		expect(SOLD.length).toBeGreaterThan(20);
		for (const entry of COSMETIC_CATALOG) {
			const goods = parseTradeGoods(tradeItemOf(entry.id));
			if (goods === null) {
				expect(isTradableCosmetic(entry)).toBe(false);
				continue;
			}
			expect(entry.source.kind).toBe("bars");
			expect(["taunt", "title"]).not.toContain(entry.kind);
		}
	});

	test("bars and robot heads do; tokens and unknown things do not", () => {
		expect(parseTradeGoods(TRADE_BARS_ID)).toEqual({ kind: "bars" });
		expect(parseTradeGoods(HEAD)).toEqual({ headId: head.id, kind: "head" });
		for (const id of [
			"",
			"token:class:elite:medic",
			tradeHeadOf("example"),
			tradeItemOf("example"),
			tradeItemOf("constructor"),
			"money",
		]) {
			expect(parseTradeGoods(id)).toBeNull();
		}
	});
});

test("bars, an item and heads change hands together, or not at all", () => {
	const first = { [HEAD]: 3, [ITEM]: 1, [TRADE_BARS_ID]: 50 };
	const second = { [TRADE_BARS_ID]: 5 };
	const give = [
		{ count: 1, itemId: ITEM },
		{ count: 2, itemId: HEAD },
	];
	const get = [{ count: 5, itemId: TRADE_BARS_ID }];
	const done = settleTrade(first, second, give, get);
	expect(done?.first[TRADE_BARS_ID]).toBe(55);
	expect(done?.first[HEAD]).toBe(1);
	expect(done?.second[ITEM]).toBe(1);
	expect(done?.second[HEAD]).toBe(2);
	expect(
		settleTrade(first, second, give, [{ count: 6, itemId: TRADE_BARS_ID }])
	).toBeNull();
	expect(checkTradeSide(give, first)).toBeNull();
	expect(checkTradeSide(give, second)).toBe("not-held");
});

test("goods read as a person would say them", () => {
	const words = (itemId: string, count: number) =>
		tradeStackWords({ count, itemId });
	expect(words(TRADE_BARS_ID, 1)).toBe("1 Australium bar");
	expect(words(TRADE_BARS_ID, 40)).toBe("40 Australium bars");
	expect(words(ITEM, 1)).toBe(item.name);
	expect(words(HEAD, 3)).toStartWith("3 ");
	expect(words("nothing", 1)).toBe("Unknown item");
	expect(headCap(head.id)).toBeGreaterThan(0);
});

describe("the rules staff set", () => {
	test("anything missing or wrong falls back to the default", () => {
		expect(parseTradeRules(undefined)).toEqual(DEFAULT_TRADE_RULES);
		expect(parseTradeRules({ bars: "yes", dailyBars: -4 })).toEqual(
			DEFAULT_TRADE_RULES
		);
		const rules = { ...DEFAULT_TRADE_RULES, bars: false, missions: 0 };
		expect(parseTradeRules(rules)).toEqual(rules);
		expect(
			parseTradeRules({ dailyBars: 10 ** 9 }).dailyBars
		).toBeLessThanOrEqual(TRADE_RULE_LIMITS.dailyBars);
	});
});

test("the control room's answer keeps only whole trades", () => {
	const trade = {
		a: { gives: [{ count: 2, itemId: TRADE_BARS_ID }], id: "1", name: "Ada" },
		b: { gives: [], id: "2", name: "Ben" },
		closedAt: null,
		createdAt: "2026-12-01T12:00:00.000Z",
		id: "o_example",
		kind: "offer",
		note: null,
		reversal: null,
		reverses: null,
		status: "accepted",
	};
	const answer = parseAdminTrades({
		rules: {},
		trades: [trade, { ...trade, a: null }, { ...trade, status: "sold" }],
	});
	expect(answer?.trades).toHaveLength(1);
	expect(answer?.trades[0] && canReverseTrade(answer.trades[0])).toBe(true);
	expect(parseAdminTrades(null)).toBeNull();
});
