import { describe, expect, test } from "bun:test";

import {
	buildLevelsAnswer,
	CASUAL_TIER_XP,
	careerPrestige,
	casualXpForLevel,
	classLevel,
	classStats,
	classStepXp,
	classXpForLevel,
	cosmeticItem,
	DEFAULT_TUNABLES,
	effectiveTunables,
	LEVEL_CLASSES,
	LEVEL_DEFAULTS,
	levelKeysReached,
	levelReward,
	levelTitles,
	levelTuningWith,
	parseLevels,
	SEASON_CAP_XP,
	seasonStars,
	tunablesProblem,
	weaponLevel,
	weaponStepXp,
	weaponXp,
	weaponsOfClass,
} from "../src/index";

describe("class levels", () => {
	test("steps are 1,000 to level 10, 2,000 to 25, 3,500 after", () => {
		expect(classStepXp(1)).toBe(1000);
		expect(classStepXp(10)).toBe(1000);
		expect(classStepXp(11)).toBe(2000);
		expect(classStepXp(25)).toBe(2000);
		expect(classStepXp(26)).toBe(3500);
		expect(classXpForLevel(50)).toBe(10 * 1000 + 15 * 2000 + 24 * 3500);
	});

	test("a bar reads level, XP into it and XP to go", () => {
		expect(classLevel(0)).toMatchObject({
			level: 1,
			xpIntoLevel: 0,
			xpToNext: 1000,
		});
		expect(classLevel(999).level).toBe(1);
		expect(classLevel(1000)).toMatchObject({ level: 2, xpIntoLevel: 0 });
		expect(classLevel(classXpForLevel(25) + 1500)).toMatchObject({
			level: 25,
			xpForLevel: 2000,
			xpIntoLevel: 1500,
			xpToNext: 500,
		});
		const top = classLevel(10_000_000);
		expect(top).toMatchObject({
			level: 50,
			maxed: true,
			xpToNext: 0,
			xpIntoLevel: 0,
		});
		expect(classLevel(-5).level).toBe(1);
	});
});

describe("weapon levels", () => {
	test("weapon XP follows the counts", () => {
		expect(
			weaponXp({
				allies: 1,
				backstabs: 1,
				blocked: 50,
				boosted: 1,
				busters: 1,
				charges: 1,
				clears: 1,
				covered: 1,
				crits: 1,
				giants: 1,
				headshots: 1,
				healing: 100,
				kills: 1,
				repaired: 200,
				saves: 1,
				sentryKills: 1,
				tankDamage: 300,
				uses: 1,
				worn: 1,
				wornGiants: 1,
			})
		).toBe(
			10 +
				40 +
				5 +
				5 +
				10 +
				50 +
				3 +
				2 +
				10 +
				2 +
				30 +
				100 +
				// The items' own jobs: allies, blocked, boosted, covered,
				// repaired, saves, sentryKills, uses.
				5 +
				1 +
				5 +
				4 +
				2 +
				40 +
				5 +
				5
		);
		expect(weaponXp({ tankDamage: 99 })).toBe(0);
		expect(weaponXp({})).toBe(0);
	});

	test("steps start at 500 and rise 10% a level; rings at 10, 20, 30", () => {
		expect(weaponStepXp(1)).toBe(500);
		expect(weaponStepXp(2)).toBe(550);
		expect(weaponStepXp(3)).toBe(605);
		expect(weaponLevel(0)).toMatchObject({ level: 1, ring: 0 });
		expect(weaponLevel(1050)).toMatchObject({ level: 3, xpIntoLevel: 0 });
		let toTen = 0;
		for (let level = 1; level < 10; level++) toTen += weaponStepXp(level);
		expect(weaponLevel(toTen)).toMatchObject({ level: 10, ring: 10 });
		expect(weaponLevel(toTen - 1)).toMatchObject({ level: 9, ring: 0 });
		const top = weaponLevel(10_000_000);
		expect(top).toMatchObject({ level: 30, maxed: true, ring: 30 });
	});
});

describe("career prestige", () => {
	test("each Casual tier past the first is a prestige", () => {
		expect(careerPrestige(0)).toMatchObject({
			prestige: 0,
			rank: 1,
			tier: 1,
			title: "",
		});
		expect(careerPrestige(CASUAL_TIER_XP)).toMatchObject({
			prestige: 0,
			rank: 150,
		});
		expect(careerPrestige(CASUAL_TIER_XP + 1)).toMatchObject({
			prestige: 1,
			rank: 151,
			tier: 2,
			title: "Prestige I",
		});
		expect(careerPrestige(2 * CASUAL_TIER_XP + 1)).toMatchObject({
			prestige: 2,
			rank: 301,
		});
		expect(careerPrestige(7 * CASUAL_TIER_XP + 1)).toMatchObject({
			prestige: 7,
			tier: 8,
			title: "Prestige VII",
		});
	});

	test("past tier 8 the rank keeps counting", () => {
		const past = careerPrestige(9 * CASUAL_TIER_XP + casualXpForLevel(10));
		expect(past).toMatchObject({ prestige: 7, rank: 9 * 150 + 10, tier: 8 });
	});
});

describe("season stars", () => {
	test("every 10,000 XP past level 100 is a star", () => {
		expect(SEASON_CAP_XP).toBe(casualXpForLevel(100));
		expect(seasonStars(9999)).toMatchObject({
			stars: 0,
			title: "",
			xpIntoStar: 9999,
		});
		expect(seasonStars(10_000)).toMatchObject({ stars: 1, xpIntoStar: 0 });
		expect(seasonStars(50_000).title).toBe("Overtime");
		expect(seasonStars(100_000).title).toBe("Double Shift");
		expect(seasonStars(250_500)).toMatchObject({
			stars: 25,
			title: "Company Man",
			xpIntoStar: 500,
		});
	});
});

describe("milestones", () => {
	test("each key pays what the spec says", () => {
		expect(levelReward("prestige:3")).toMatchObject({
			bars: 10,
			itemId: "title-prestige-3",
			title: "Prestige III",
		});
		expect(levelReward("star:4:1")).toMatchObject({
			bars: 3,
			itemId: null,
		});
		expect(levelReward("star:4:5")).toMatchObject({
			itemId: "title-overtime",
			title: "Overtime",
		});
		expect(levelReward("star:4:25")?.title).toBe("Company Man");
		expect(levelReward("class:pyro:10")).toMatchObject({
			bars: 5,
			itemId: "banner-class-pyro",
			itemKind: "banner",
			title: "",
		});
		expect(levelReward("class:pyro:25")).toMatchObject({
			bars: 10,
			title: "Veteran Pyro",
		});
		expect(levelReward("class:pyro:50")).toMatchObject({
			bars: 20,
			title: "Pyro Lifer",
		});
		expect(levelReward("weapon-top:direct-hit")).toMatchObject({
			bars: 3,
		});
		expect(levelReward("weapon-top:direct-hit")).not.toHaveProperty("shards");
		for (const bad of [
			"prestige:8",
			"prestige:0",
			"class:pyro:11",
			"class:robot:10",
			"star:x:1",
			"nope",
		]) {
			expect(levelReward(bad)).toBeNull();
		}
	});

	test("no milestone pays XP, and every item is in the Locker catalog", () => {
		const keys = [
			...Array.from({ length: 7 }, (_, index) => `prestige:${index + 1}`),
			"star:1:5",
			"star:1:10",
			"star:1:25",
			...LEVEL_CLASSES.flatMap(({ id }) =>
				[10, 25, 50].map((level) => `class:${id}:${level}`)
			),
		];
		for (const key of keys) {
			const reward = levelReward(key);
			expect(reward).not.toBeNull();
			expect(reward && "xp" in reward).toBe(false);
			const item = cosmeticItem(reward?.itemId);
			expect(item?.name).toBe(reward?.itemName);
			expect(item?.kind).toBe(reward?.itemKind ?? undefined);
			expect(item?.source).toMatchObject({
				kind: "earned",
				rule: { itemId: reward?.itemId, type: "rewardGrant" },
			});
		}
	});

	test("reached keys come from career, season, class and weapon", () => {
		const keys = levelKeysReached({
			careerXp: 2 * CASUAL_TIER_XP + 1,
			classXp: { pyro: classXpForLevel(25), scout: 50 },
			seasonKey: 4,
			seasonOvertimeXp: 20_000,
			weaponCounts: { "direct-hit": { kills: 100_000 }, shotgun: { kills: 1 } },
		});
		expect(keys).toEqual([
			"prestige:1",
			"prestige:2",
			"star:4:1",
			"star:4:2",
			"class:pyro:10",
			"class:pyro:25",
			"weapon-top:direct-hit",
		]);
		expect(levelTitles(keys)).toEqual([
			"Prestige I",
			"Prestige II",
			"Veteran Pyro",
		]);
	});
});

describe("the answer", () => {
	const counts = {
		"direct-hit": { clears: 4, giants: 2, kills: 30, worn: 50 },
		"rocket-launcher": { clears: 6, kills: 20, tankDamage: 5000, worn: 40 },
	};

	test("class stats add the blows and keep loadout counts at their best", () => {
		const stats = classStats("soldier", counts);
		expect(stats.kills).toBe(50);
		expect(stats.giants).toBe(2);
		expect(stats.tankDamage).toBe(5000);
		expect(stats.clears).toBe(6);
		expect(stats.worn).toBe(50);
		expect(classStats("medic", counts).kills).toBe(0);
	});

	test("built and read back the same", () => {
		const answer = buildLevelsAnswer({
			careerXp: CASUAL_TIER_XP + 1,
			classSeconds: { soldier: 3600 },
			classXp: { soldier: 12_500 },
			paid: ["prestige:1", "class:soldier:10"],
			seasonNumber: 4,
			seasonOvertimeXp: 12_000,
			steamId: "76561198000000000",
			weaponCounts: counts,
		});
		expect(answer.classes.map((entry) => entry.classId)).toEqual(
			LEVEL_CLASSES.map((entry) => entry.id)
		);
		const soldier = answer.classes.find((entry) => entry.classId === "soldier");
		expect(soldier).toMatchObject({
			level: 12,
			seconds: 3600,
			xpIntoLevel: 500,
		});
		expect(soldier?.weapons.map((weapon) => weapon.id)).toEqual([
			"rocket-launcher",
			"direct-hit",
		]);
		expect(soldier?.weapons[1]).toMatchObject({
			counts: counts["direct-hit"],
			totalXp: 880,
		});
		expect(answer.prestige).toMatchObject({ prestige: 1, tier: 2 });
		expect(answer.season).toMatchObject({ seasonNumber: 4, stars: 1 });
		expect(answer.titles).toEqual(["Prestige I"]);
		expect(parseLevels(JSON.parse(JSON.stringify(answer)))).toEqual(answer);
	});

	test("the reader drops what the rules do not know", () => {
		expect(parseLevels(null)).toBeNull();
		expect(parseLevels({ classes: "x" })).toBeNull();
		const read = parseLevels({
			classes: [
				{ classId: "robot", level: 9 },
				{
					classId: "pyro",
					level: 99,
					weapons: [{ id: "nope" }, { id: "flare-gun", level: 3, ring: 10 }],
				},
			],
			prestige: { prestige: 12, tier: 1 },
			season: { stars: -1, title: "Boss" },
		});
		expect(read?.classes).toHaveLength(9);
		const pyro = read?.classes.find((entry) => entry.classId === "pyro");
		expect(pyro).toMatchObject({ level: 50, maxed: true });
		expect(pyro?.weapons).toHaveLength(1);
		expect(pyro?.weapons[0]).toMatchObject({ level: 3, ring: 0 });
		expect(read?.prestige).toMatchObject({
			prestige: 7,
			tier: 8,
			title: "Prestige VII",
		});
		expect(read?.season).toMatchObject({ stars: 0, title: "" });
	});
});

describe("tunables", () => {
	test("every level number is an admin tunable, defaults unchanged", () => {
		expect(levelTuningWith(DEFAULT_TUNABLES)).toEqual(LEVEL_DEFAULTS);
		const tuned = levelTuningWith(
			effectiveTunables({ tunables: { levels: { starXp: 5000 } } })
		);
		expect(seasonStars(10_000, tuned).stars).toBe(2);
		expect(
			tunablesProblem({ levels: { classMilestones: [25, 10, 50] } })
		).toContain("classMilestones");
		expect(
			tunablesProblem({ levels: { weaponRings: [10, 20, 40] } })
		).toContain("weaponRings");
		expect(tunablesProblem({ levels: { weaponXpPer: [1] } })).toContain(
			"weaponXpPer"
		);
		expect(tunablesProblem({ levels: { prestigeBars: 75 } })).toBeUndefined();
		// Saved before Renown had one currency (#178): retired, not refused.
		expect(
			tunablesProblem({
				levels: { classMilestoneShards: [1, 2, 3], starShards: 10 },
			})
		).toBeUndefined();
	});

	test("every class has weapons to level", () => {
		for (const { id } of LEVEL_CLASSES) {
			expect(weaponsOfClass(id).length).toBeGreaterThan(0);
		}
	});
});
