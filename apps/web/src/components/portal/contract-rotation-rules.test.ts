import { describe, expect, test } from "bun:test";
import { cosmeticItem } from "@renown/game-data";
import type { DailyRotation, RotationContract } from "../contract-rotation";
import {
	photoMapId,
	placeOf,
	REROLL_SOURCES,
	rerollBlock,
	rerollNote,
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
		expect(rerollBlock(false, rotation)?.short).toBe("Sign in to reroll");
		expect(rerollBlock(true, rotation)?.short).toBe("No rerolls left today");
		expect(
			rerollBlock(true, { ...rotation, daily: daily({ rerollsLeft: 1 }) })
		).toBeNull();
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
		const out = rerollBlock(true, {
			daily: daily({ rerollsLeft: 0 }),
		} as Parameters<typeof rerollBlock>[1]);
		expect(out).not.toBeNull();
		for (const text of [REROLL_SOURCES, String(out?.long)]) {
			expect(text).not.toContain("Catalog");
			expect(text).toContain("daily duty");
		}
	});
});
