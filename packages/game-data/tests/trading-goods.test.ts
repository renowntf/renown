import { describe, expect, test } from "bun:test";
import {
	canReverseTrade,
	CHAT_REPORT_REASONS,
	checkTradeSide,
	COSMETIC_CATALOG,
	DEFAULT_TRADE_RULES,
	headCap,
	isOneSided,
	isTradableCosmetic,
	normalizeStacks,
	parseAdminTrades,
	parseTradeGoods,
	parseTradeReports,
	parseTradeRules,
	parseTradeWords,
	ROBOT_HEAD_KINDS,
	settleTrade,
	TRADE_BARS_ID,
	TRADE_RULE_LIMITS,
	tradeHeadOf,
	tradeItemOf,
	tradeKey,
	tradeStackWords,
	tradeWaitHours,
	tradeWorth,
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

	test("the Heavy's head trades under one id, whichever is sent", () => {
		const old = tradeHeadOf("heavyweapons:robot");
		const heavy = tradeHeadOf("heavy");
		expect(parseTradeGoods(old)).toEqual({ headId: "heavy", kind: "head" });
		expect(tradeKey(old)).toBe(heavy);
		expect(
			normalizeStacks([
				{ count: 2, itemId: old },
				{ count: 3, itemId: heavy },
			])
		).toEqual([{ count: 5, itemId: heavy }]);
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

	test("every number is kept, and cut at its most", () => {
		const { blockedItems: _items, ...numbers } = TRADE_RULE_LIMITS;
		for (const [key, most] of Object.entries(numbers)) {
			expect(parseTradeRules({ [key]: 2 })).toMatchObject({ [key]: 2 });
			expect(parseTradeRules({ [key]: most + 1 })).toMatchObject({
				[key]: most,
			});
			expect(parseTradeRules({ [key]: 1.5 })).toEqual(DEFAULT_TRADE_RULES);
		}
	});
});

describe("what a side is worth", () => {
	const bars = (count: number) => [{ count, itemId: TRADE_BARS_ID }];
	const rules = { bigBars: 100, gapBars: 40, waitHours: 24 };

	test("bars count as bars, items at their price, heads as they melt", () => {
		expect(tradeWorth([])).toBe(0);
		expect(tradeWorth(bars(40))).toBe(40);
		const price = item.source.kind === "bars" ? item.source.bars : 0;
		expect(price).toBeGreaterThan(0);
		expect(tradeWorth([{ count: 1, itemId: ITEM }])).toBe(price);
		const one = tradeWorth([{ count: 1, itemId: HEAD }]);
		expect(one).toBeGreaterThan(0);
		expect(tradeWorth([...bars(5), { count: 2, itemId: HEAD }])).toBe(
			5 + 2 * one
		);
		expect(tradeWorth([{ count: 3, itemId: "token:class:elite:medic" }])).toBe(
			0
		);
	});

	test("a trade is one-sided from the set gap, whoever gives more", () => {
		expect(isOneSided(rules, bars(39), [])).toBe(false);
		expect(isOneSided(rules, bars(40), [])).toBe(true);
		expect(isOneSided(rules, [], bars(40))).toBe(true);
		expect(isOneSided(rules, bars(90), bars(90))).toBe(false);
		expect(isOneSided({ gapBars: 0 }, bars(9), bars(9))).toBe(false);
	});

	test("big and one-sided offers wait, the rest do not", () => {
		expect(tradeWaitHours(rules, bars(99), bars(90))).toBe(0);
		expect(tradeWaitHours(rules, bars(100), bars(100))).toBe(24);
		expect(tradeWaitHours(rules, bars(45), bars(5))).toBe(24);
		expect(tradeWaitHours({ ...rules, waitHours: 0 }, bars(500), [])).toBe(0);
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
	expect(answer?.trades[0]?.oneSided).toBe(false);
	expect(answer?.changes).toEqual([]);
	expect(parseAdminTrades(null)).toBeNull();
});

test("the control room reads the changes of the rules and the reports", () => {
	const at = "2026-12-01T12:00:00.000Z";
	const answer = parseAdminTrades({
		changes: [
			{ at, by: "Example Staff", from: {}, rev: 2, to: { dailyBars: 10 } },
			{ by: "Example Staff", rev: 1 },
		],
		rules: {},
		trades: [],
	});
	expect(answer?.changes).toHaveLength(1);
	expect(answer?.changes[0]?.from.dailyBars).toBe(
		DEFAULT_TRADE_RULES.dailyBars
	);
	expect(answer?.changes[0]?.to.dailyBars).toBe(10);

	const [reason] = CHAT_REPORT_REASONS;
	const report = {
		about: { id: "2", name: "Ben" },
		at,
		by: { id: "1", name: "Ada" },
		id: "r_example",
		note: "",
		reason,
		tradeId: "o_example",
	};
	expect(
		parseTradeReports({
			next: "1700000000000-r_example",
			reports: [report, { ...report, about: null }, { ...report, reason: "?" }],
		})
	).toEqual({ next: "1700000000000-r_example", reports: [report] });
	expect(parseTradeReports({ reports: [] })?.next).toBeNull();
	expect(parseTradeReports({ error: "Not found" })).toBeNull();

	expect(
		parseTradeWords({
			lines: [{ at, by: "Ada", text: "Deal?" }, { by: "Ben" }],
			message: { by: "Ada", text: "Fair swap" },
		})
	).toEqual({
		lines: [{ at, by: "Ada", text: "Deal?" }],
		message: { by: "Ada", text: "Fair swap" },
	});
	expect(parseTradeWords({ lines: [], message: null })?.message).toBeNull();
	expect(parseTradeWords(null)).toBeNull();
});
