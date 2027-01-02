import { describe, expect, test } from "bun:test";

import { tradeNotifications } from "../notifications/notification-producers";
import {
	type BoardAnswer,
	keepBoard,
	NO_BOARD,
	shownBoard,
	waitingTrades,
} from "../trade-state";
import { TRADING_LIVE, tradingOpen } from "../use-trades";
import { itemsPages, shownItemsPage } from "./items-pages";

// R-04: the Trading tab, its page and the /items#trade link stay hidden, and
// the site does not ask for the trade board at all, until trading is switched
// on. From then on they show only to a merc the API answers.

describe("Items pages", () => {
	test("trading stays switched off on the site", () => {
		expect(TRADING_LIVE).toBe(false);
		expect(tradingOpen({ status: "ready" })).toBe(false);
	});

	test("trading is open only when the trade board answered", () => {
		expect(tradingOpen({ status: "ready" })).toBe(TRADING_LIVE);
		expect(tradingOpen({ status: "closed" })).toBe(false);
		expect(tradingOpen({ status: "loading" })).toBe(false);
		expect(tradingOpen({ status: "error" })).toBe(false);
	});

	test("no Trading tab while trading is closed", () => {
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

	test("with the site switched on, a merc sees no trading while only staff try it", () => {
		const steamId = "76561198000000001";
		// The API answers everybody but staff 404, which is "closed".
		const answers: BoardAnswer[] = [{ kind: "closed" }, { kind: "failed" }];
		for (const answer of answers) {
			const { board, status } = shownBoard(
				keepBoard(NO_BOARD, steamId, answer),
				steamId
			);
			const trading = tradingOpen({ status }, true);
			expect(trading).toBe(false);
			expect(itemsPages({ trading })).not.toContain("trade");
			expect(shownItemsPage("trade", itemsPages({ trading }))).toBe("backpack");
			expect(waitingTrades(board)).toBe(0);
			expect(tradeNotifications(board, Date.now())).toEqual([]);
		}
		expect(tradingOpen({ status: "ready" }, true)).toBe(true);
	});
});
