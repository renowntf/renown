import { describe, expect, test } from "bun:test";
import { cosmeticItem } from "@renown/game-data";
import type { DailyRotation, RotationContract } from "../contract-rotation";
import {
	orderRerollBlock,
	photoMapId,
	placeOf,
	REROLL_SOURCES,
	rerollBlock,
	rerollNote,
	weeklyRerollBlock,
} from "./contract-rotation-rules";

// Example data only.
function contract(over: Partial<RotationContract>): RotationContract {
	return {
		completedAt: null,
		description: "",
		done: false,
		goal: 10,
		id: "example",
		mapId: null,
		missionId: null,
		progress: 0,
		reward: { bars: 0, xp: 0 },
		statKey: "robots",
		title: "Example order",
		tracked: false,
		...over,
	};
}

function daily(over: Partial<DailyRotation>): DailyRotation {
	return {
		contracts: [],
		freeReroll: null,
		rerollItems: null,
		rerollsLeft: 1,
		resetsAt: "2026-12-03T00:00:00.000Z",
		...over,
	};
}

describe("contract rotation rules", () => {
	test("a contract with no map or mission is played anywhere", () => {
		const any = contract({});
		expect(placeOf(any)).toBe("");
		expect(photoMapId(any)).toBeNull();
		expect(photoMapId(contract({ mapId: "mvm_decoy" }))).toBe("mvm_decoy");
	});

	test("reroll is blocked signed out and with none left", () => {
		const rotation = {
			daily: daily({ rerollsLeft: 0 }),
			finished: null,
			weekly: {
				bonus: { completed: false, reward: { bars: 0, xp: 0 } },
				contracts: [],
				resetsAt: "2026-12-08T00:00:00.000Z",
			},
		};
		expect(rerollBlock(false, rotation, "UTC")?.short).toBe(
			"Sign in to reroll"
		);
		// An account without Steam is not told it spent rerolls it never had.
		expect(rerollBlock(true, rotation, "UTC")?.short).toBe(
			"Link Steam to reroll"
		);
		const used = {
			...rotation,
			daily: daily({ freeReroll: false, rerollsLeft: 0 }),
		};
		const spent = rerollBlock(true, used, "Asia/Kolkata");
		expect(spent?.short).toBe("No rerolls left today");
		// 00:00 UTC is 05:30 on this merc's clock.
		expect(spent?.long).toContain("5:30");
		expect(
			rerollBlock(
				true,
				{ ...rotation, daily: daily({ rerollsLeft: 1 }) },
				"UTC"
			)
		).toBeNull();
	});

	test("an order that is itself a reroll cannot be rerolled again", () => {
		const first = contract({ id: "daily-2026-12-03-robots" });
		const second = contract({ id: "daily-2026-12-03-r1-tanks" });
		expect(orderRerollBlock(null, first)).toBeNull();
		expect(orderRerollBlock(null, second)?.short).toBe("Rerolled already");
		// What stops every order comes first.
		const board = { long: "Sign in.", short: "Sign in to reroll" };
		expect(orderRerollBlock(board, second)).toBe(board);
	});

	test("a weekly operation takes a Contract Reroll, never the free one", () => {
		const board = (over: Partial<DailyRotation>) =>
			({ daily: daily(over) }) as Parameters<typeof weeklyRerollBlock>[1];
		const short = (authenticated: boolean, over: Partial<DailyRotation>) =>
			weeklyRerollBlock(authenticated, board(over))?.short;
		const held = { freeReroll: false, rerollItems: 1, rerollsLeft: 1 };
		expect(short(false, held)).toBe("Sign in to reroll");
		expect(short(true, { rerollsLeft: 0 })).toBe("Link Steam to reroll");
		expect(
			short(true, { freeReroll: true, rerollItems: 0, rerollsLeft: 1 })
		).toBe("Needs a Contract Reroll");
		expect(weeklyRerollBlock(true, board(held))).toBeNull();
	});

	test("an operation that is itself a reroll waits for next week", () => {
		const first = contract({ id: "weekly-2026-12-01-robots" });
		const second = contract({ id: "weekly-2026-12-01-r1-tanks" });
		expect(orderRerollBlock(null, first)).toBeNull();
		expect(orderRerollBlock(null, second)?.long).toContain("once a week");
	});

	test("the rerolls note counts rerolls or names the free one", () => {
		expect(rerollNote(daily({ rerollsLeft: 1 }))).toBe("1 reroll left");
		expect(rerollNote(daily({ rerollsLeft: 2 }))).toBe("2 rerolls left");
		expect(rerollNote(daily({ freeReroll: true, rerollItems: 1 }))).toBe(
			"Free reroll ready · 1 Contract Reroll"
		);
		expect(rerollNote(daily({ freeReroll: false, rerollItems: 3 }))).toBe(
			"Free reroll used · 3 Contract Rerolls"
		);
	});

	test("no reroll text sends a merc to buy one: the API never sells it", () => {
		// cosmetics-store.ts refuses every consumable ("Not in the catalog yet").
		expect(cosmeticItem("useful-contract-reroll")?.consumable).toBe(true);
		const rotation = {
			daily: daily({ freeReroll: false, rerollsLeft: 0 }),
		} as Parameters<typeof rerollBlock>[1];
		const out = rerollBlock(true, rotation, "UTC");
		expect(out).not.toBeNull();
		for (const text of [REROLL_SOURCES, String(out?.long)]) {
			expect(text).not.toContain("Catalog");
			expect(text).toContain("daily duty");
		}
	});
});
