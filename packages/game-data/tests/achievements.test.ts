import { describe, expect, test } from "bun:test";

import {
	ACHIEVEMENT_COIN_COUNT,
	ACHIEVEMENT_TIERS,
	ACHIEVEMENTS,
	achievementState,
	achievementTask,
	achievementUnit,
	isCatalogStatKey,
} from "../src/index";

describe("achievements", () => {
	test("ids are unique and goals climb", () => {
		expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(
			ACHIEVEMENTS.length
		);
		for (const achievement of ACHIEVEMENTS) {
			const [a, b, c, d] = achievement.goals;
			expect(a).toBeGreaterThan(0);
			expect(b).toBeGreaterThan(a);
			expect(c).toBeGreaterThan(b);
			expect(d).toBeGreaterThan(c);
			expect(achievement.task).toContain("{n}");
			if (achievement.source.kind === "stat") {
				expect(isCatalogStatKey(achievement.source.stat)).toBeTrue();
			}
		}
		expect(ACHIEVEMENT_COIN_COUNT).toBe(
			ACHIEVEMENTS.length * ACHIEVEMENT_TIERS.length
		);
	});

	test("a goal of 1 has its unit in the singular", () => {
		for (const achievement of ACHIEVEMENTS) {
			const [first, second] = achievement.goals;
			if (first === 1 && achievement.unit.endsWith("s")) {
				expect(achievementUnit(achievement, first)).not.toBe(achievement.unit);
			}
			expect(achievementUnit(achievement, second)).toBe(achievement.unit);
		}
		const bump = ACHIEVEMENTS.find((a) => a.id === "things-that-go-bump");
		expect(bump && achievementUnit(bump, 1)).toBe("boss");
	});

	test("the tier is the best metal reached", () => {
		const scrap = ACHIEVEMENTS.find((a) => a.id === "scrap-merchant");
		if (!scrap) throw new Error("missing");
		expect(achievementState(scrap, 0)).toMatchObject({ next: 100, tier: -1 });
		expect(achievementState(scrap, 100)).toMatchObject({ next: 1000, tier: 0 });
		expect(achievementState(scrap, 4890)).toMatchObject({
			next: 5000,
			tier: 1,
		});
		expect(achievementState(scrap, 99_999)).toMatchObject({
			next: null,
			tier: 3,
		});
		expect(achievementTask(scrap, 25_000)).toBe("Destroy 25,000 robots");
	});
});
