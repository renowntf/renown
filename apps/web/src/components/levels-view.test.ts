import { describe, expect, test } from "bun:test";
import {
	buildLevelsAnswer,
	careerPrestige,
	parseLevels,
	WEAPON_COUNTERS,
} from "@renown/game-data";

import {
	CLASS_SORTS,
	classRing,
	formatCount,
	formatPlayTime,
	levelShare,
	MAIN_STATS,
	mainStats,
	masteryRing,
	prestigeLine,
	ringLabel,
	ringTone,
	sortClasses,
	starRow,
	statLabel,
	strangeWeaponName,
	totalSeconds,
	weaponCountCells,
	weaponLevelOf,
} from "@/components/levels-view";

const answer = buildLevelsAnswer({
	careerXp: 1_200_000,
	classSeconds: { medic: 9000, soldier: 400_000, spy: 1200 },
	classXp: { medic: 61_000, soldier: 131_000, spy: 12_400 },
	paid: [],
	seasonNumber: 1,
	seasonOvertimeXp: 76_400,
	steamId: "76561198000000000",
	weaponCounts: {
		"direct-hit": { giants: 400, kills: 8620 },
		knife: { backstabs: 900, kills: 1000 },
		"medi-gun": { charges: 300, healing: 1_480_000 },
		shotgun: { kills: 120 },
	},
});

describe("formatPlayTime", () => {
	test("reads minutes, then hours and minutes, then whole hours", () => {
		expect(formatPlayTime(0)).toBe("");
		expect(formatPlayTime(Number.NaN)).toBe("");
		expect(formatPlayTime(20)).toBe("1 min");
		expect(formatPlayTime(45 * 60)).toBe("45 min");
		expect(formatPlayTime(3 * 3600 + 20 * 60)).toBe("3 h 20 min");
		expect(formatPlayTime(2 * 3600)).toBe("2 h");
		expect(formatPlayTime(1234 * 3600 + 59 * 60)).toBe("1,234 h");
	});
});

describe("formatCount", () => {
	test("keeps small counts whole and shortens big ones", () => {
		expect(formatCount(9999)).toBe("9,999");
		expect(formatCount(12_400)).toBe("12.4K");
		expect(formatCount(1_480_000)).toBe("1.5M");
		expect(formatCount(-3)).toBe("0");
	});
});

describe("levelShare", () => {
	test("is the share into the level, full when maxed", () => {
		expect(
			levelShare({ maxed: false, xpForLevel: 2000, xpIntoLevel: 500 })
		).toBe(0.25);
		expect(levelShare({ maxed: true, xpForLevel: 0, xpIntoLevel: 0 })).toBe(1);
		expect(levelShare({ maxed: false, xpForLevel: 0, xpIntoLevel: 9 })).toBe(0);
	});
});

describe("main stats", () => {
	test("every class has its own, led by what it does best", () => {
		expect(Object.keys(MAIN_STATS)).toHaveLength(9);
		expect(MAIN_STATS.medic[0]).toBe("healing");
		expect(MAIN_STATS.spy[0]).toBe("backstabs");
		expect(MAIN_STATS.sniper).toContain("headshots");
		expect(MAIN_STATS.heavy).toContain("tankDamage");
	});

	test("reads the class's summed stats with class words", () => {
		const medic = answer.classes.find((entry) => entry.classId === "medic");
		const cells = medic ? mainStats(medic) : [];
		expect(cells[0]).toEqual({
			counter: "healing",
			label: "Healing",
			value: 1_480_000,
		});
		expect(cells[1]?.label).toBe("ÜberCharges");
		expect(statLabel("charges", "soldier")).toBe("Banners");
		expect(statLabel("charges", "engineer")).toBe("Charges");
		expect(statLabel("allies", "soldier")).toBe("Allies buffed");
		// Every count a weapon keeps has a name on the page.
		for (const counter of WEAPON_COUNTERS) {
			expect(statLabel(counter)).not.toBe(counter);
			expect(statLabel(counter)).toMatch(/^[A-ZÜ]/);
		}
	});

	test("lists a weapon's counts above zero in order", () => {
		expect(
			weaponCountCells({ giants: 3, healing: 0, kills: 12 }).map(
				(cell) => cell.counter
			)
		).toEqual(["kills", "giants"]);
	});
});

describe("sortClasses", () => {
	test("sorts by level, then by play time and stats", () => {
		const byLevel = sortClasses(answer.classes, "level").map(
			(entry) => entry.classId
		);
		expect(byLevel.slice(0, 3)).toEqual(["soldier", "medic", "spy"]);
		// Untouched classes stay in TF2's order.
		expect(byLevel.slice(3)).toEqual([
			"scout",
			"pyro",
			"demoman",
			"heavy",
			"engineer",
			"sniper",
		]);
		expect(sortClasses(answer.classes, "time")[0]?.classId).toBe("soldier");
		expect(sortClasses(answer.classes, "healing")[0]?.classId).toBe("medic");
		expect(sortClasses(answer.classes, "kills")[0]?.classId).toBe("soldier");
		expect(sortClasses(answer.classes, "level", true).at(-1)?.classId).toBe(
			"soldier"
		);
	});

	test("offers a sort for each column", () => {
		expect(CLASS_SORTS.map((sort) => sort.id)).toContain("time");
		expect(totalSeconds(answer)).toBe(410_200);
		expect(totalSeconds(null)).toBe(0);
	});
});

describe("weaponLevelOf", () => {
	test("finds the weapon in its class, or in any class, else level 1", () => {
		const directHit = weaponLevelOf(answer, "soldier", "direct-hit");
		expect(directHit.level).toBe(30);
		expect(directHit.ring).toBe(30);
		// The Shotgun as an Engineer: counted under the Soldier.
		expect(
			weaponLevelOf(answer, "engineer", "shotgun").totalXp
		).toBeGreaterThan(0);
		const fresh = weaponLevelOf(answer, "scout", "scattergun");
		expect(fresh.level).toBe(1);
		expect(fresh.ring).toBe(0);
		expect(weaponLevelOf(null, "soldier", "direct-hit").level).toBe(1);
	});

	test("survives the round trip through the parser", () => {
		const parsed = parseLevels(JSON.parse(JSON.stringify(answer)));
		expect(weaponLevelOf(parsed, "soldier", "direct-hit").ring).toBe(30);
		expect(weaponLevelOf(parsed, "medic", "medi-gun").ring).toBe(20);
	});

	test("names a counted weapon like a Strange", () => {
		expect(
			strangeWeaponName(weaponLevelOf(answer, "soldier", "direct-hit"))
		).toBe("Hale's Own Direct Hit");
		expect(strangeWeaponName(weaponLevelOf(null, "scout", "scattergun"))).toBe(
			"Scattergun"
		);
	});
});

describe("rings", () => {
	test("bronze at 10, silver at 20, gold at 30", () => {
		expect(ringTone(0)).toBeNull();
		expect(ringTone(9)).toBeNull();
		expect(ringTone(10)).toBe("bronze");
		expect(ringTone(20)).toBe("silver");
		expect(ringTone(30)).toBe("gold");
		expect(ringLabel(30)).toBe("Gold ring");
		expect(ringLabel(0)).toBe("");
	});

	test("class levels take the same metals at 10, 25 and 50", () => {
		expect(classRing(9)).toBe(0);
		expect(classRing(10)).toBe(10);
		expect(classRing(25)).toBe(20);
		expect(classRing(50)).toBe(30);
	});

	test("a mastery rank colours the badge: bronze, silver, then gold", () => {
		expect([0, 1, 2, 3, 4, 5].map(masteryRing)).toEqual([
			0, 10, 10, 20, 20, 30,
		]);
	});
});

describe("prestige and stars", () => {
	test("the line names the prestige and the rank", () => {
		expect(prestigeLine(answer.prestige)).toBe(
			`Prestige II · Rank ${answer.prestige.rank}`
		);
		expect(prestigeLine(careerPrestige(1000))).toBe("Rank 2");
	});

	test("draws stars up to a row and counts the rest", () => {
		expect(starRow(7)).toEqual({ drawn: 7, more: 0 });
		expect(starRow(27)).toEqual({ drawn: 10, more: 17 });
		expect(starRow(-1)).toEqual({ drawn: 0, more: 0 });
		expect(answer.season.stars).toBe(7);
	});
});
