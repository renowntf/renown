import { describe, expect, test } from "bun:test";

import {
	checkTradeSide,
	isTradableItem,
	normalizeStacks,
	parseLiveTrade,
	parseTradeBoard,
	parseTradeItemId,
	sameStacks,
	settleTrade,
	TRADE_MAX_STACKS,
	tradableStacks,
} from "../src/index";

const MINE = { "class:elite:medic": 1, "class:freelance:soldier": 14 };
const THEIRS = { "weapon:mercenary:primary": 3 };

describe("trade items", () => {
	test("only tokens trade", () => {
		expect(isTradableItem("token:class:elite:medic")).toBe(true);
		expect(isTradableItem("token:weapon:freelance:melee")).toBe(true);
		expect(isTradableItem("token:class:elite:melee")).toBe(false);
		expect(isTradableItem("token:weapon:elite:medic")).toBe(false);
		expect(isTradableItem("token:class:golden:medic")).toBe(false);
		expect(isTradableItem("token:class:elite:medic:extra")).toBe(false);
		expect(isTradableItem("spell:fireball")).toBe(false);
		expect(isTradableItem("medal-season-tank-buster")).toBe(false);
	});

	test("an item id names the key in the token inventory", () => {
		expect(parseTradeItemId("token:class:elite:medic")?.tokenKey).toBe(
			"class:elite:medic"
		);
	});

	test("stacks merge, lose empties and list the best tier first", () => {
		expect(
			normalizeStacks([
				{ count: 2, itemId: "token:class:freelance:soldier" },
				{ count: 0, itemId: "token:class:freelance:heavy" },
				{ count: 1, itemId: "token:class:elite:medic" },
				{ count: 3, itemId: "token:class:freelance:soldier" },
				{ count: 1, itemId: "hat:team-captain" },
			])
		).toEqual([
			{ count: 1, itemId: "token:class:elite:medic" },
			{ count: 5, itemId: "token:class:freelance:soldier" },
		]);
	});

	test("an inventory lists what can be traded", () => {
		expect(tradableStacks({ ...MINE, "class:freelance:nobody": 4 })).toEqual([
			{ count: 1, itemId: "token:class:elite:medic" },
			{ count: 14, itemId: "token:class:freelance:soldier" },
		]);
	});

	test("the same stacks in another order are the same side", () => {
		expect(
			sameStacks(
				[
					{ count: 1, itemId: "token:class:elite:medic" },
					{ count: 2, itemId: "token:class:freelance:soldier" },
				],
				[
					{ count: 2, itemId: "token:class:freelance:soldier" },
					{ count: 1, itemId: "token:class:elite:medic" },
				]
			)
		).toBe(true);
	});
});

describe("a side of a trade", () => {
	test("is fine when the merc holds every item", () => {
		expect(
			checkTradeSide(
				[{ count: 14, itemId: "token:class:freelance:soldier" }],
				MINE
			)
		).toBeNull();
	});

	test("is refused for more than the merc holds, also split over stacks", () => {
		expect(
			checkTradeSide(
				[{ count: 15, itemId: "token:class:freelance:soldier" }],
				MINE
			)
		).toBe("not-held");
		expect(
			checkTradeSide(
				[
					{ count: 8, itemId: "token:class:freelance:soldier" },
					{ count: 8, itemId: "token:class:freelance:soldier" },
				],
				MINE
			)
		).toBe("not-held");
	});

	test("is refused for a part, a negative count or an unknown item", () => {
		for (const count of [0, -1, 1.5]) {
			expect(
				checkTradeSide(
					[{ count, itemId: "token:class:freelance:soldier" }],
					MINE
				)
			).toBe("not-tradable");
		}
		expect(checkTradeSide([{ count: 1, itemId: "spell:fireball" }], MINE)).toBe(
			"not-tradable"
		);
	});

	test("holds a limited number of different items", () => {
		const classes = ["scout", "soldier", "pyro", "demoman", "heavy"];
		const tiers = ["freelance", "mercenary", "commando", "elite"];
		const keys = classes.flatMap((name) =>
			tiers.map((tier) => `class:${tier}:${name}`)
		);
		const tokens = Object.fromEntries(keys.map((key) => [key, 1]));
		const stacks = keys.map((key) => ({ count: 1, itemId: `token:${key}` }));
		expect(
			checkTradeSide(stacks.slice(0, TRADE_MAX_STACKS), tokens)
		).toBeNull();
		expect(checkTradeSide(stacks, tokens)).toBe("too-many");
	});
});

describe("settling a trade", () => {
	test("moves both sides and keeps the total", () => {
		const done = settleTrade(
			MINE,
			THEIRS,
			[{ count: 10, itemId: "token:class:freelance:soldier" }],
			[{ count: 3, itemId: "token:weapon:mercenary:primary" }]
		);
		expect(done).toEqual({
			first: {
				"class:elite:medic": 1,
				"class:freelance:soldier": 4,
				"weapon:mercenary:primary": 3,
			},
			second: { "class:freelance:soldier": 10 },
		});
		// The inventories that went in are untouched.
		expect(MINE["class:freelance:soldier"]).toBe(14);
	});

	test("a gift has one empty side", () => {
		expect(
			settleTrade(
				MINE,
				THEIRS,
				[{ count: 1, itemId: "token:class:elite:medic" }],
				[]
			)
		).toEqual({
			first: { "class:freelance:soldier": 14 },
			second: { "class:elite:medic": 1, "weapon:mercenary:primary": 3 },
		});
	});

	test("moves nothing when a side no longer holds its items", () => {
		expect(
			settleTrade(
				MINE,
				THEIRS,
				[{ count: 1, itemId: "token:class:elite:medic" }],
				[{ count: 4, itemId: "token:weapon:mercenary:primary" }]
			)
		).toBeNull();
	});

	test("an empty trade is no trade", () => {
		expect(settleTrade(MINE, THEIRS, [], [])).toBeNull();
	});
});

describe("reading the API", () => {
	const partner = { displayName: "Example Heavy", id: "p2", online: true };

	test("a board drops offers it cannot read", () => {
		const board = parseTradeBoard({
			blocks: [partner, { id: "p3" }],
			hidesGoods: true,
			historyCut: true,
			inventory: [{ count: 2, itemId: "token:class:elite:medic" }],
			invites: [{ expiresAt: "2026-11-28T10:00:00Z", id: "l1", partner }],
			liveId: null,
			offers: [
				{
					createdAt: "2026-11-28T09:00:00Z",
					expiresAt: "2026-12-12T09:00:00Z",
					id: "o1",
					incoming: true,
					message: "Deal?",
					number: 42,
					partner,
					status: "open",
					theirItems: [{ count: 1, itemId: "token:class:elite:medic" }],
					waitsUntil: "2026-11-29T09:00:00Z",
					yourItems: [],
				},
				{ id: "o2", status: "open" },
			],
			playerId: "p1",
		});
		expect(board?.offers).toHaveLength(1);
		expect(board?.historyCut).toBe(true);
		expect(board?.offers[0]?.partner.seasonLevel).toBeNull();
		expect(board?.offers[0]?.waitsUntil).toStartWith("2026-11-29T09:00:00");
		expect(board?.blocks.map(({ id }) => id)).toEqual(["p2"]);
		expect(board?.hidesGoods).toBe(true);
		expect(board?.invites[0]?.partner.displayName).toBe("Example Heavy");
		expect(parseTradeBoard({ error: "Not found" })).toBeNull();
	});

	test("a side cannot be confirmed without being ready", () => {
		const trade = parseLiveTrade({
			chat: [],
			id: "l1",
			partner,
			rev: 3,
			startedAt: "2026-11-28T09:00:00Z",
			status: "open",
			them: { confirmed: true, items: [], present: true, ready: false },
			you: { confirmed: true, items: [], present: true, ready: true },
		});
		expect(trade?.them.confirmed).toBe(false);
		expect(trade?.you.confirmed).toBe(true);
	});
});
