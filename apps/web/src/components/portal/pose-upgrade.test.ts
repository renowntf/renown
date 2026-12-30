import { describe, expect, test } from "bun:test";

import type { CosmeticSource } from "../cosmetics/types";
import { poseUpgradeState } from "./pose-upgrade-state";

const LAUGH = "pose-schadenfreude";
const MOVES = "pose-schadenfreude-animated";
const SOURCES: ReadonlyMap<string, CosmeticSource> = new Map([
	[MOVES, { bars: 18, kind: "bars" }],
	[
		"pose-loadout-idle-animated",
		{ how: "Reach season level 50", kind: "earned" },
	],
]);

describe("poseUpgradeState", () => {
	test("the pose comes first, signed out too", () => {
		const first = { kind: "pose-first", price: 18 } as const;
		expect(poseUpgradeState(LAUGH, SOURCES, null)).toEqual(first);
		expect(
			poseUpgradeState(LAUGH, SOURCES, { bars: 500, owned: [] })
		).toEqual(first);
	});

	test("with the pose it costs its bars, and says how many are missing", () => {
		expect(
			poseUpgradeState(LAUGH, SOURCES, { bars: 18, owned: [LAUGH] })
		).toEqual({ kind: "buy", price: 18, upgradeId: MOVES });
		expect(
			poseUpgradeState(LAUGH, SOURCES, { bars: 5, owned: [LAUGH] })
		).toEqual({ kind: "short", missing: 13, price: 18 });
	});

	test("once bought it is yours", () => {
		expect(
			poseUpgradeState(LAUGH, SOURCES, { bars: 0, owned: [LAUGH, MOVES] })
		).toEqual({ kind: "yours" });
	});

	test("the loadout stance is earned, never sold", () => {
		expect(
			poseUpgradeState("pose-loadout-idle", SOURCES, {
				bars: 500,
				owned: ["pose-loadout-idle"],
			})
		).toEqual({ how: "Reach season level 50", kind: "earned" });
	});

	test("nothing before the Catalog answers, or for another item", () => {
		expect(poseUpgradeState(LAUGH, new Map(), null)).toBeNull();
		expect(poseUpgradeState("hat-bonk-helm", SOURCES, null)).toBeNull();
	});
});
