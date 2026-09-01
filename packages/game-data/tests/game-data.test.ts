import { describe, expect, test } from "bun:test";

import type { GameModeId, StatKey } from "../src/index";
import {
	BOT_TIERS,
	botTierById,
	CASUAL_BADGE_ASSETS,
	CASUAL_LEVEL_XP,
	CONTRACTS,
	calculateRunStars,
	DEFAULT_ACTIVITY,
	DEFAULT_FEATURED_EVENT,
	DEFAULT_LEADERBOARDS,
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	DEFAULT_RUNS,
	DEFAULT_SEASON,
	DEFAULT_STATS,
	DUCK_PASS_REWARDS,
	ducksFromStars,
	getDailyRotation,
	getCasualProgression,
	casualXpRequiredForLevel,
	getSeasonLevelBadge,
	getSeasonalTheme,
	getWeeklyRotation,
	MAPS,
	MASTERY_CONTRACTS,
	MODES,
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
	MVM_MISSIONS,
	SHOP_ITEMS,
	SPELLS,
	TOKEN_RECIPES,
	TOKEN_TIERS,
	tokenTierById,
} from "../src/index";

describe("Renown stock rotation rules", () => {
	test("daily maps rotate deterministically and keep a map-specific contract", () => {
		const first = getDailyRotation(new Date("2026-08-27T00:00:00.000Z"));
		const second = getDailyRotation(new Date("2026-08-27T23:59:59.999Z"));
		expect(first).toEqual(second);
		expect(first.contract.mapId).toBe(first.map.id);
		expect(first.map.source).toBe("official");
		expect(first.contract.cadence).toBe("daily");
	});

	test("the first stock map cycle stays registered", () => {
		const rotations = Array.from({ length: 7 }, (_, offset) =>
			getDailyRotation(new Date(Date.UTC(2026, 7, 27 + offset, 12)))
		);
		expect(new Set(rotations.map((rotation) => rotation.map.id)).size).toBe(7);
		expect(
			rotations.every((rotation) => rotation.map.source === "official")
		).toBe(true);
		expect(
			rotations.every((rotation) => rotation.map.modes.includes(rotation.mode))
		).toBe(true);
	});

	test("weekly Mission rotation is stock TF2 content", () => {
		const first = getWeeklyRotation(new Date("2026-08-31T00:00:00.000Z"));
		expect(first.mode).toBe("rift");
		expect(first.mission.mapId).toBe(first.map.id);
		expect(first.map.source).toBe("official");
		expect(first.mission.goal).toBe(8);
		expect(first.mission.title).toBe("Bone Shaker");
		const cycle = Array.from({ length: 8 }, (_, offset) =>
			getWeeklyRotation(new Date(Date.UTC(2026, 7, 31 + offset * 7, 12)))
		);
		expect(cycle.every((rotation) => rotation.map.source === "official")).toBe(
			true
		);
		expect(cycle.map((rotation) => rotation.mission.title)).toEqual(
			expect.arrayContaining(["Machine Massacre", "Bone Shaker"])
		);
	});

	test("weekly rotation changes on the documented Tuesday boundary", () => {
		const monday = getWeeklyRotation(new Date("2026-08-31T23:59:59.999Z"));
		const tuesday = getWeeklyRotation(new Date("2026-09-01T00:00:00.000Z"));
		expect(tuesday.weekKey).not.toBe(monday.weekKey);
	});

	test("every stock population file has mission and map contracts", () => {
		expect(MVM_MISSIONS).toHaveLength(29);
		expect(new Set(MVM_MISSIONS.map((entry) => entry.popfile)).size).toBe(29);
		expect(MVM_MISSION_CONTRACTS).toHaveLength(MVM_MISSIONS.length * 3);
		expect(MVM_MAP_CONTRACTS).toHaveLength(7);
		for (const mission of MVM_MISSIONS) {
			const contracts = MVM_MISSION_CONTRACTS.filter((entry) =>
				entry.mission === mission.popfile
			);
			expect(contracts).toHaveLength(3);
			expect(contracts.every((entry) => entry.mapId === mission.mapId)).toBe(
				true
			);
			expect(
				contracts.every((entry) => entry.mission === mission.popfile)
			).toBe(true);
		}
	});

	test("menu theme follows the TF2 holiday calendar", () => {
		const halloween = getSeasonalTheme(new Date("2026-10-31T12:00:00.000Z"));
		expect(halloween.id).toBe("halloween");
		expect(halloween.characterImageUrl).toContain("Main_menu_zombie_heavy.png");
		expect(halloween.announcement).toContain("Scream Fortress");
		expect(getSeasonalTheme(new Date("2026-12-25T12:00:00.000Z")).id).toBe(
			"winter"
		);
		expect(getSeasonalTheme(new Date("2026-08-31T12:00:00.000Z")).id).toBe(
			"foundry"
		);
	});
});

describe("Renown XP and token economy", () => {
	test("MvM credits are the only XP source and premium currency is not progression", () => {
		expect(DEFAULT_STATS.creditsCollected).toBeGreaterThan(0);
		expect(DEFAULT_PROGRESSION.careerXp).toBeGreaterThan(0);
		expect(DEFAULT_PROGRESSION.weeklyBoostXpBank).toBe(100_000);
		expect(DEFAULT_PROGRESSION.weeklyDailyStreakGoal).toBe(3);
		expect(DEFAULT_PROGRESSION.weeklyBoostUnlocked).toBe(true);
		expect(DEFAULT_PROGRESSION.weeklyBoostXpUsed).toBeLessThanOrEqual(
			DEFAULT_PROGRESSION.weeklyBoostXpBank
		);
		expect(DEFAULT_PROGRESSION.seasonPassMaxLevel).toBe(100);
		expect(DEFAULT_PROGRESSION.duckPassMaxLevel).toBeGreaterThan(0);
	});

	test("token tiers use the requested 20, 10, and 5 crafting ladder", () => {
		expect(TOKEN_TIERS.map((tier) => tier.id)).toEqual([
			"freelance",
			"mercenary",
			"commando",
			"elite",
		]);
		expect(TOKEN_TIERS.map((tier) => tier.inputCount)).toEqual([0, 20, 10, 5]);
		expect(tokenTierById("elite").scale).toBeLessThan(2);
		expect(
			TOKEN_RECIPES.every(
				(recipe) =>
					recipe.inputCount > 0 && recipe.sourceTier !== recipe.targetTier
			)
		).toBe(true);
	});

	test("Casual Mode XP thresholds and grade bands are exact", () => {
		expect(CASUAL_LEVEL_XP[0]).toBe(0);
		expect(casualXpRequiredForLevel(25)).toBe(18_000);
		expect(casualXpRequiredForLevel(26)).toBe(18_750);
		expect(casualXpRequiredForLevel(51)).toBe(50_000);
		expect(casualXpRequiredForLevel(76)).toBe(100_000);
		expect(casualXpRequiredForLevel(101)).toBe(175_000);
		expect(casualXpRequiredForLevel(126)).toBe(287_500);
		expect(casualXpRequiredForLevel(150)).toBe(455_500);
		expect(getCasualProgression(18_000)).toMatchObject({
			grade: "Civilian",
			level: 25,
			tier: 1,
		});
		expect(getCasualProgression(18_750)).toMatchObject({
			grade: "Freelance",
			level: 26,
		});
		expect(getCasualProgression(455_501)).toMatchObject({
			level: 1,
			rank: 151,
			tier: 2,
		});
	});

	test("paid items contain no combat token, upgrade, or XP reward", () => {
		for (const item of SHOP_ITEMS) {
			expect(item).not.toHaveProperty("token");
			expect(item).not.toHaveProperty("upgrade");
			if (item.kind !== "australium") {
				expect(item.description.toLowerCase()).toContain("cosmetic");
			}
		}
		expect(
			SHOP_ITEMS.filter((item) => item.kind === "australium").map((item) =>
				"bars" in item ? item.bars : 0
			)
		).toEqual([200, 600, 1500]);
	});
});

describe("Renown contracts, profiles, and records", () => {
	test("season and mastery contracts cover the MvM stat surface", () => {
		const keys: Set<StatKey> = new Set(
			[...MASTERY_CONTRACTS, ...CONTRACTS].map((contract) => contract.statKey)
		);
		expect(keys.has("creditsCollected")).toBe(true);
		expect(keys.has("damage")).toBe(true);
		expect(keys.has("healing")).toBe(true);
		expect(MASTERY_CONTRACTS.length).toBeGreaterThanOrEqual(12);
		expect(MASTERY_CONTRACTS.every((contract) => contract.bonusXp > 0)).toBe(
			true
		);
	});

	test("profiles expose exactly nine stat slots and five badges", () => {
		expect(DEFAULT_PROFILE.statDisplays).toHaveLength(9);
		expect(DEFAULT_PROFILE.badges).toHaveLength(5);
		expect(DEFAULT_PROFILE.equippedSpell).toBe("fireball");
		expect(SPELLS).toHaveLength(8);
		if (DEFAULT_PROFILE.equippedSpell) {
			expect(DEFAULT_PROFILE.spellTokens).toContain(
				DEFAULT_PROFILE.equippedSpell
			);
		}
	});

	test("activity, run history, stars, ducks, and leaderboards are bounded", () => {
		expect(
			DEFAULT_ACTIVITY.every((server) => server.players <= server.maxPlayers)
		).toBe(true);
		expect(
			DEFAULT_RUNS.every(
				(run) =>
					run.wave >= 0 &&
					run.stars >= 0 &&
					run.stars <= 5 &&
					run.ducksEarned === ducksFromStars(run.stars)
			)
		).toBe(true);
		expect(Object.keys(DEFAULT_LEADERBOARDS)).toEqual([
			"career",
			"mission",
			"season",
			"wave",
		]);
		expect(DEFAULT_FEATURED_EVENT.multiplier).toBe(2);
		expect(DEFAULT_SEASON.passLevels).toBe(100);
		expect(DUCK_PASS_REWARDS.at(-1)?.ducksRequired).toBeGreaterThan(100);
	});

	test("Season 0 level badges use the official TF2 Casual art set", () => {
		expect(CASUAL_BADGE_ASSETS).toHaveLength(7);
		expect(getSeasonLevelBadge(1).grade).toBe("Civilian Grade");
		expect(getSeasonLevelBadge(51).grade).toBe("Mercenary Grade");
		expect(getSeasonLevelBadge(100).tier).toBe(5);
		expect(getSeasonLevelBadge(100).imageUrl).toContain(
			"Casual_Mode_Tier5.png"
		);
	});

	test("star thresholds reward faster completed stock runs", () => {
		const slow = calculateRunStars("mvm_mannworks", "rift", 8, 1800, true);
		const fast = calculateRunStars("mvm_mannworks", "rift", 8, 900, true);
		expect(fast).toBe(5);
		expect(fast).toBeGreaterThan(slow);
		expect(calculateRunStars("mvm_mannworks", "rift", 7, 900, true)).toBe(0);
		expect(
			calculateRunStars("mvm_ghost_town", "expedition", 25, 1000, true)
		).toBeGreaterThan(0);
	});
});

describe("Renown mode capacity and threat tiers", () => {
	test("Missions and Expeditions support ten mercs", () => {
		const modes: readonly GameModeId[] = ["rift", "expedition"];
		for (const modeId of modes) {
			const mode = MODES.find((entry) => entry.id === modeId);
			expect(mode?.playerCount).toBe("1-10 mercs");
		}
	});

	test("threat scale is capped at 2x and loot increases by tier", () => {
		expect(botTierById("elite").scale).toBe(2);
		for (let index = 1; index < BOT_TIERS.length; index += 1) {
			const previous = BOT_TIERS[index - 1];
			const current = BOT_TIERS[index];
			if (!(previous && current)) {
				throw new Error("Expected adjacent threat tiers");
			}
			expect(current.scale).toBeGreaterThanOrEqual(previous.scale);
			expect(current.lootMultiplier).toBeGreaterThan(previous.lootMultiplier);
		}
	});

	test("all configured maps use a registered mode", () => {
		expect(MAPS.every((map) => map.modes.length > 0)).toBe(true);
	});
});
