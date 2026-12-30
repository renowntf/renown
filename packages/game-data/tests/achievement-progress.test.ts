import { describe, expect, test } from "bun:test";

import {
	ACHIEVEMENT_COIN_COUNT,
	ACHIEVEMENT_NEWS_MAX,
	ACHIEVEMENT_TIERS,
	ACHIEVEMENTS,
	type AchievementNumbers,
	achievementCoinKey,
	achievementProgress,
	achievementStrike,
	achievementValue,
	coinsToStrike,
	EMPTY_ACHIEVEMENT_NUMBERS,
	findAchievement,
	isAchievementCoin,
	MVM_MISSIONS,
	robotsLoggedCount,
	type StruckCoin,
	stockMissionCounts,
} from "../src/index";

// Example data only: the numbers and dates below are made up.

function numbers(fields: Partial<AchievementNumbers> = {}): AchievementNumbers {
	return { ...EMPTY_ACHIEVEMENT_NUMBERS, ...fields };
}

function entry(progress: ReturnType<typeof achievementProgress>, id: string) {
	const found = progress.achievements.find((item) => item.id === id);
	if (!found) {
		throw new Error(`No achievement ${id}`);
	}
	return found;
}

describe("the catalog", () => {
	test("every achievement has four rising goals, a unique id and a title", () => {
		const ids = new Set<string>();
		for (const definition of ACHIEVEMENTS) {
			expect(definition.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
			expect(ids.has(definition.id)).toBe(false);
			ids.add(definition.id);
			expect(definition.goals).toHaveLength(ACHIEVEMENT_TIERS.length);
			expect(definition.goals[0]).toBeGreaterThan(0);
			for (let tier = 1; tier < definition.goals.length; tier++) {
				expect(definition.goals[tier]).toBeGreaterThan(
					definition.goals[tier - 1] ?? 0
				);
			}
			expect(definition.title.trim()).not.toBe("");
			// The game shows names and titles in chat, where braces are colors.
			expect(`${definition.name}${definition.title}`).not.toMatch(/[{}]/);
		}
		expect(ACHIEVEMENT_COIN_COUNT).toBe(ACHIEVEMENTS.length * 4);
	});

	test("the XP of a tier rises with the metal and stays under the game's cap", () => {
		let last = 0;
		for (const tier of ACHIEVEMENT_TIERS) {
			expect(tier.xp).toBeGreaterThan(last);
			// RENOWN_ACHIEVEMENT_XP_CAP in the plugin's achievements.inc.
			expect(tier.xp).toBeLessThanOrEqual(10_000);
			last = tier.xp;
		}
	});

	test("names fit the game's chat buffers", () => {
		// achievements.inc reads a name and a title into 64 bytes and a metal
		// into 24.
		for (const definition of ACHIEVEMENTS) {
			expect(Buffer.byteLength(definition.name)).toBeLessThan(64);
			expect(Buffer.byteLength(definition.title)).toBeLessThan(64);
		}
		for (const tier of ACHIEVEMENT_TIERS) {
			expect(Buffer.byteLength(tier.label)).toBeLessThan(24);
		}
	});

	test("the collecting goals can be reached with stock content", () => {
		const maps = new Set(MVM_MISSIONS.map((mission) => mission.mapId)).size;
		expect(findAchievement("tour-of-duty")?.goals[3]).toBeLessThanOrEqual(
			MVM_MISSIONS.length
		);
		expect(findAchievement("stamp-collector")?.goals[3]).toBeLessThanOrEqual(
			maps
		);
	});
});

describe("achievementValue", () => {
	test("reads a stat, scaled to the achievement's unit and rounded down", () => {
		const hours = findAchievement("shift-worker");
		expect(hours).toBeDefined();
		if (!hours) {
			return;
		}
		expect(
			achievementValue(
				hours.source,
				numbers({ stats: { timePlayedSeconds: 3599 } })
			)
		).toBe(0);
		expect(
			achievementValue(
				hours.source,
				numbers({ stats: { timePlayedSeconds: 7300 } })
			)
		).toBe(2);
	});

	test("reads the Collector's Book counts and the career level", () => {
		const all = numbers({
			careerLevel: 12,
			mapStamps: 3,
			medals: 4,
			missionsCleared: 5,
			robotsLogged: 6,
			spells: 7,
		});
		const read = (id: string) => {
			const definition = findAchievement(id);
			return definition ? achievementValue(definition.source, all) : -1;
		};
		expect(read("career-merc")).toBe(12);
		expect(read("stamp-collector")).toBe(3);
		expect(read("decorated")).toBe(4);
		expect(read("tour-of-duty")).toBe(5);
		expect(read("robot-spotter")).toBe(6);
		expect(read("spellbound")).toBe(7);
	});

	test("a missing, negative or broken number counts as zero", () => {
		const robots = findAchievement("scrap-merchant");
		expect(robots).toBeDefined();
		if (!robots) {
			return;
		}
		expect(achievementValue(robots.source, numbers())).toBe(0);
		expect(
			achievementValue(robots.source, numbers({ stats: { robotsKilled: -5 } }))
		).toBe(0);
		expect(
			achievementValue(
				robots.source,
				numbers({ stats: { robotsKilled: Number.NaN } })
			)
		).toBe(0);
	});
});

describe("stockMissionCounts", () => {
	test("counts different stock missions and their maps", () => {
		expect(
			stockMissionCounts([
				"mvm_decoy",
				"mvm_decoy_advanced",
				"MVM_Decoy",
				"mvm_coaltown",
			])
		).toEqual({ mapStamps: 2, missionsCleared: 3 });
	});

	test("ignores missions that are not Mann Co. stock", () => {
		expect(
			stockMissionCounts(["mvm_example_workshop_mission", "", "run"])
		).toEqual({ mapStamps: 0, missionsCleared: 0 });
	});
});

describe("robotsLoggedCount", () => {
	test("the Heavy counts once under its old id and its own", () => {
		const old = { giant: false, id: "heavyweapons" };
		expect(robotsLoggedCount([old])).toBe(1);
		expect(robotsLoggedCount([old, { giant: false, id: "heavy" }])).toBe(1);
		expect(robotsLoggedCount([old, { giant: true, id: "heavyweapons" }])).toBe(
			2
		);
	});
});

describe("coinsToStrike", () => {
	test("strikes every tier up to the one reached, lower metals first", () => {
		const coins = coinsToStrike(
			numbers({ stats: { robotsKilled: 1200, tanksDestroyed: 5 } }),
			new Set()
		);
		expect(coins).toEqual([
			{ achievementId: "scrap-merchant", tier: 0, value: 1200 },
			{ achievementId: "tank-buster", tier: 0, value: 5 },
			{ achievementId: "scrap-merchant", tier: 1, value: 1200 },
		]);
	});

	test("leaves out the coins the merc already has", () => {
		const coins = coinsToStrike(
			numbers({ stats: { robotsKilled: 1200 } }),
			new Set([achievementCoinKey("scrap-merchant", 0)])
		);
		expect(coins).toEqual([
			{ achievementId: "scrap-merchant", tier: 1, value: 1200 },
		]);
	});

	test("strikes nothing for a merc with nothing counted", () => {
		expect(coinsToStrike(numbers(), new Set())).toEqual([]);
	});
});

describe("achievementStrike", () => {
	test("names the coin, its metal and its XP", () => {
		expect(achievementStrike("tank-buster", 1)).toEqual({
			id: "tank-buster",
			label: "Bronze",
			name: "Tank Buster",
			tier: 1,
			tierId: "bronze",
			title: "",
			xp: 250,
		});
	});

	test("only the Australium coin carries the title", () => {
		expect(achievementStrike("stamp-collector", 2)?.title).toBe("");
		expect(achievementStrike("stamp-collector", 3)).toMatchObject({
			label: "Australium",
			title: "Philatelist",
			xp: 1000,
		});
	});

	test("answers null for a coin the catalog does not have", () => {
		expect(achievementStrike("no-such-feat", 0)).toBeNull();
		expect(achievementStrike("tank-buster", 4)).toBeNull();
		expect(achievementStrike("tank-buster", -1)).toBeNull();
		expect(achievementStrike("tank-buster", 1.5)).toBeNull();
		expect(isAchievementCoin("tank-buster", 3)).toBe(true);
		expect(isAchievementCoin("tank-buster", 4)).toBe(false);
	});

	test("one answer never carries more coins than the game announces", () => {
		// RENOWN_ACHIEVEMENT_NEWS_MAX in the plugin's achievements.inc.
		expect(ACHIEVEMENT_NEWS_MAX).toBe(8);
	});
});

describe("achievementProgress", () => {
	test("a merc with nothing counted has no coins", () => {
		const progress = achievementProgress(null, numbers(), []);
		expect(progress.steamId).toBeNull();
		expect(progress.achievements).toHaveLength(ACHIEVEMENTS.length);
		expect(progress.coins).toBe(0);
		expect(progress.coinsByTier).toEqual([0, 0, 0, 0]);
		expect(progress.coinsTotal).toBe(ACHIEVEMENT_COIN_COUNT);
		expect(progress.titles).toEqual([]);
		expect(progress.xpEarned).toBe(0);
		expect(progress.xpPending).toBe(0);
		for (const [index, item] of progress.achievements.entries()) {
			expect(item.id).toBe(ACHIEVEMENTS[index]?.id ?? "");
			expect(item.tier).toBe(-1);
			expect(item.next).toBe(ACHIEVEMENTS[index]?.goals[0] ?? null);
			expect(item.struckAt).toEqual([null, null, null, null]);
		}
	});

	test("counts paid XP apart from XP that waits for a game server", () => {
		const coins: StruckCoin[] = [
			{
				achievementId: "scrap-merchant",
				paid: true,
				struckAt: "2026-11-20T12:00:00.000Z",
				tier: 0,
			},
			{
				achievementId: "scrap-merchant",
				paid: false,
				struckAt: "2026-11-21T12:00:00.000Z",
				tier: 1,
			},
		];
		const progress = achievementProgress(
			"76561198000004001",
			numbers({ stats: { robotsKilled: 6000 } }),
			coins
		);
		const robots = entry(progress, "scrap-merchant");
		expect(robots.tier).toBe(2);
		expect(robots.value).toBe(6000);
		expect(robots.next).toBe(25_000);
		expect(robots.struckAt).toEqual([
			"2026-11-20T12:00:00.000Z",
			"2026-11-21T12:00:00.000Z",
			null,
			null,
		]);
		expect(progress.coins).toBe(3);
		expect(progress.coinsByTier).toEqual([1, 1, 1, 0]);
		expect(progress.xpEarned).toBe(100);
		// Bronze is struck but not announced; Silver is reached, not struck.
		expect(progress.xpPending).toBe(250 + 500);
	});

	test("a struck coin stays when its number drops", () => {
		const progress = achievementProgress(
			"76561198000004001",
			numbers({ spells: 0 }),
			[
				{
					achievementId: "spellbound",
					paid: true,
					struckAt: "2026-11-20T12:00:00.000Z",
					tier: 1,
				},
			]
		);
		const spells = entry(progress, "spellbound");
		expect(spells.value).toBe(0);
		expect(spells.tier).toBe(1);
		expect(spells.next).toBe(6);
		// Gravel was never stored, but a merc with Bronze has it too.
		expect(progress.coinsByTier).toEqual([1, 1, 0, 0]);
		expect(progress.xpEarned).toBe(250);
		expect(progress.xpPending).toBe(100);
	});

	test("the Australium coin ends the ladder and gives the title", () => {
		const progress = achievementProgress(
			"76561198000004001",
			numbers({ mapStamps: 7, stats: { tanksDestroyed: 1000 } }),
			[]
		);
		expect(entry(progress, "stamp-collector").tier).toBe(3);
		expect(entry(progress, "stamp-collector").next).toBeNull();
		expect(progress.titles).toEqual(["Tank Buster", "Philatelist"]);
		expect(progress.coinsByTier).toEqual([2, 2, 2, 2]);
	});

	test("coins of a feat the catalog no longer has are left out", () => {
		const progress = achievementProgress("76561198000004001", numbers(), [
			{
				achievementId: "retired-feat",
				paid: true,
				struckAt: "2026-11-20T12:00:00.000Z",
				tier: 3,
			},
			{
				achievementId: "tank-buster",
				paid: true,
				struckAt: "2026-11-20T12:00:00.000Z",
				tier: 9,
			},
		]);
		expect(progress.coins).toBe(0);
		expect(progress.xpEarned).toBe(0);
	});
});
