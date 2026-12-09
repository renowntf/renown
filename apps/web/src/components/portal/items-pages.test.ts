import { describe, expect, test } from "bun:test";

import { TRADING_LIVE, tradingOpen } from "../use-trades";
import { itemsPages, shownItemsPage } from "./items-pages";

// R-04: trading has no API route yet, so the Trading tab, its page and the
// /items#trade link stay hidden, and the site does not ask for the trade
// board at all, until trading is switched on with its server route.

describe("Items pages", () => {
	test("trading stays switched off while the API has no trades route", () => {
		expect(TRADING_LIVE).toBe(false);
		expect(tradingOpen({ status: "ready" })).toBe(false);
	});

	test("trading is open only when the trade board answered", () => {
		expect(tradingOpen({ status: "ready" })).toBe(TRADING_LIVE);
		expect(tradingOpen({ status: "closed" })).toBe(false);
		expect(tradingOpen({ status: "loading" })).toBe(false);
		expect(tradingOpen({ status: "error" })).toBe(false);
	});

	test("no Trading tab while the trades route is missing", () => {
		expect(itemsPages({ trading: false })).toEqual([
			"backpack",
			"book",
			"gifts",
		]);
		expect(itemsPages({ trading: true })).toEqual([
			"backpack",
			"book",
			"trade",
			"gifts",
		]);
	});

	test("/items#trade opens the backpack while trading is hidden", () => {
		const closed = itemsPages({ trading: false });
		expect(shownItemsPage("trade", closed)).toBe("backpack");
		expect(shownItemsPage("gifts", closed)).toBe("gifts");
		expect(shownItemsPage("trade", itemsPages({ trading: true }))).toBe(
			"trade"
		);
	});
});
