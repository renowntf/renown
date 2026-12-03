import { describe, expect, test } from "bun:test";
import {
	strangeRankName,
	weaponById,
	weaponMasterySnapshot,
	weaponsOfClass,
} from "@renown/game-data";

import {
	closestSteps,
	masteredCount,
	parseWeaponMastery,
	quartermasterOf,
	slotGroups,
	standingOf,
	strangeName,
	topWeapons,
	wideTitles,
} from "@/components/weapon-mastery-view";

describe("parseWeaponMastery", () => {
	test("refuses an answer without weapons", () => {
		expect(parseWeaponMastery(null)).toBeNull();
		expect(parseWeaponMastery({ titles: [] })).toBeNull();
		expect(parseWeaponMastery({ weapons: [] })).toBeNull();
	});

	test("drops unknown weapons and keeps ranks in bounds", () => {
		const answer = parseWeaponMastery({
			titles: ["Direct Hit Master", 4],
			weapons: {
				"direct-hit": { goal: 0, progress: 0, rank: 9, strangeCount: 8600 },
				"not-a-weapon": { rank: 3 },
				shotgun: { goal: 25, progress: 900, rank: 2, strange: "Truly Feared" },
			},
		});
		expect(answer?.weapons.has("not-a-weapon")).toBe(false);
		expect(answer?.weapons.get("direct-hit")?.rank).toBe(5);
		expect(answer?.weapons.get("direct-hit")?.strange).toBe("Hale's Own");
		expect(answer?.weapons.get("shotgun")?.progress).toBe(25);
		expect(answer?.titles).toEqual(["Direct Hit Master"]);
	});

	test("reads what the rules work out", () => {
		const snapshot = weaponMasterySnapshot({
			"direct-hit": { giants: 120, kills: 2600 },
		});
		const answer = parseWeaponMastery({ titles: [], weapons: snapshot });
		const weapon = weaponById("direct-hit");
		expect(weapon).toBeDefined();
		if (!weapon) {
			return;
		}
		const standing = standingOf(answer, weapon);
		expect(standing.rank).toBe(5);
		expect(standing.strange).toBe(strangeRankName(2600));
		expect(strangeName(weapon, standing)).toBe(
			`${strangeRankName(2600)} Direct Hit`
		);
		expect(masteredCount(answer)).toBe(1);
	});
});

describe("screens", () => {
	test("a class's weapons are all in one slot group each", () => {
		for (const classId of ["soldier", "spy", "engineer"] as const) {
			const grouped = slotGroups(classId).flatMap((group) => group.weapons);
			expect(grouped.length).toBe(weaponsOfClass(classId).length);
		}
		expect(slotGroups("spy").map((group) => group.label)).toContain("Watch");
	});

	test("Quartermaster counts the class's mastered weapons", () => {
		const answer = parseWeaponMastery({
			weapons: { "direct-hit": { rank: 5 }, shotgun: { rank: 5 } },
		});
		const soldier = quartermasterOf(answer, "soldier");
		expect(soldier.mastered).toBe(2);
		expect(soldier.total).toBe(weaponsOfClass("soldier").length);
		expect(quartermasterOf(answer, "scout").mastered).toBe(0);
	});

	test("closest steps put the largest share first and skip Rank V", () => {
		const answer = parseWeaponMastery({
			weapons: {
				"black-box": { goal: 250, progress: 200, rank: 1 },
				"direct-hit": { rank: 5 },
				shotgun: { goal: 25, progress: 5, rank: 2 },
			},
		});
		const steps = closestSteps(answer, "soldier", 3);
		expect(steps.map((entry) => entry.weapon.id)).toEqual([
			"black-box",
			"shotgun",
			"rocket-launcher",
		]);
		expect(closestSteps(answer, null).length).toBe(6);
	});

	test("the shelf ranks by rank and leaves untouched weapons off", () => {
		const answer = parseWeaponMastery({
			titles: ["Direct Hit Master", "Gunsmith", "Soldier Quartermaster"],
			weapons: {
				"direct-hit": { rank: 5, strangeCount: 10 },
				knife: { rank: 0, strangeCount: 3 },
				shotgun: { rank: 2 },
			},
		});
		expect(topWeapons(answer).map((entry) => entry.weapon.id)).toEqual([
			"direct-hit",
			"shotgun",
		]);
		expect(wideTitles(answer?.titles ?? [])).toEqual([
			"Gunsmith",
			"Soldier Quartermaster",
		]);
	});
});
