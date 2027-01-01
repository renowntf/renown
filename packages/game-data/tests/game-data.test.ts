import { describe, expect, test } from "bun:test";

import type { GameModeId, StatKey } from "../src/index";
import {
	AOT_ROUTE_CONTRACTS,
	AOT_ROUTES,
	BOT_TIERS,
	bestCasualLevel,
	botTierById,
	CASUAL_BADGE_LEVELS,
	CASUAL_LEVEL_XP,
	CONTRACTS,
	casualBadge,
	casualXpRequiredForLevel,
	DEFAULT_ACTIVITY,
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_FEATURED_EVENT,
	DEFAULT_LEADERBOARDS,
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	DEFAULT_RUNS,
	DEFAULT_SEASON,
	DEFAULT_STATS,
	ducksFromStars,
	getCasualProgression,
	getDailyExpeditionRotations,
	getDailyMissionRotation,
	getDailyRotation,
	getSeasonalTheme,
	getSeasonLevelBadge,
	getWeeklyMissionRotations,
	getWeeklyRotation,
	MAPS,
	MASTERY_CONTRACTS,
	MODES,
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
	MVM_MISSIONS,
	SEASON_PASS_REWARDS,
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
			const contracts = MVM_MISSION_CONTRACTS.filter(
				(entry) => entry.mission === mission.popfile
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

	test("AOT routes are offered inside the daily and weekly queues", () => {
		const date = new Date("2026-09-01T00:00:00.000Z");
		const aotConfig = {
			...DEFAULT_ADMIN_CONFIG,
			operation: {
				...DEFAULT_ADMIN_CONFIG.operation,
				rotationPool: "aot" as const,
			},
		};
		const expeditions = getDailyExpeditionRotations(date, aotConfig);
		const dailyMission = getDailyMissionRotation(date, aotConfig);
		const weeklyMissions = getWeeklyMissionRotations(date, aotConfig);

		expect(AOT_ROUTES).toHaveLength(5);
		expect(AOT_ROUTE_CONTRACTS).toHaveLength(15);
		expect(expeditions).toHaveLength(2);
		expect(new Set(expeditions.map((rotation) => rotation.map.id)).size).toBe(
			2
		);
		expect(dailyMission.mode).toBe("rift");
		expect(dailyMission.aotRoute?.mapId).toBe(dailyMission.map.id);
		expect(weeklyMissions).toHaveLength(5);
		expect(
			new Set(weeklyMissions.map((rotation) => rotation.aotRoute?.id)).size
		).toBe(5);
		expect(
			[...expeditions, dailyMission].every((rotation) =>
				rotation.map.modes.includes(rotation.mode)
			)
		).toBe(true);
	});

	test("daily and weekly operation cards use distinct maps when the pool allows it", () => {
		const date = new Date("2026-09-01T00:00:00.000Z");
		const expeditions = getDailyExpeditionRotations(date);
		const dailyMission = getDailyMissionRotation(date);
		const weeklyMissions = getWeeklyMissionRotations(date);
		expect(new Set(expeditions.map((rotation) => rotation.map.id)).size).toBe(
			expeditions.length
		);
		expect(
			new Set([
				...expeditions.map((rotation) => rotation.map.id),
				dailyMission.map.id,
			]).size
		).toBe(expeditions.length + 1);
		expect(
			new Set(weeklyMissions.map((rotation) => rotation.map.id)).size
		).toBe(weeklyMissions.length);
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
		expect(DEFAULT_STATS.creditsCollected).toBe(0);
		expect(DEFAULT_PROGRESSION.careerXp).toBe(0);
		expect(DEFAULT_PROGRESSION.weeklyBoostXpBank).toBe(100_000);
		expect(DEFAULT_PROGRESSION.weeklyDailyStreakGoal).toBe(3);
		expect(DEFAULT_PROGRESSION.weeklyBoostUnlocked).toBe(false);
		expect(DEFAULT_PROGRESSION.weeklyBoostXpUsed).toBeLessThanOrEqual(
			DEFAULT_PROGRESSION.weeklyBoostXpBank
		);
		expect(DEFAULT_PROGRESSION.seasonPassMaxLevel).toBe(100);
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
		expect(getCasualProgression(8 * 455_500 + 1)).toMatchObject({
			level: 150,
			rank: 1200,
			tier: 8,
		});
	});

	test("the best career level stays 150 once a tier is full", () => {
		expect(bestCasualLevel(0)).toBe(1);
		expect(bestCasualLevel(18_750)).toBe(26);
		expect(bestCasualLevel(455_499)).toBe(149);
		expect(bestCasualLevel(455_500)).toBe(150);
		expect(bestCasualLevel(455_501)).toBe(150);
	});

	test("paid items contain no combat token, upgrade, or XP reward", () => {
		for (const item of SHOP_ITEMS) {
			expect(item).not.toHaveProperty("token");
			expect(item).not.toHaveProperty("upgrade");
			expect(item.description.toLowerCase()).toContain("cosmetic");
		}
	});

	test("Australium bars are earned only, never sold for money", () => {
		for (const item of SHOP_ITEMS) {
			expect(item).not.toHaveProperty("bars");
			expect(item.id.startsWith("australium")).toBe(false);
		}
	});

	test("Season 0 seeds a complete cosmetic-only 100-level track", () => {
		expect(SEASON_PASS_REWARDS).toHaveLength(100);
		expect(SEASON_PASS_REWARDS.map((reward) => reward.level)).toEqual(
			Array.from({ length: 100 }, (_, index) => index + 1)
		);
		expect(
			SEASON_PASS_REWARDS.every(
				(reward) => reward.free.kind !== "badge" || reward.level % 10 === 0
			)
		).toBe(true);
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

	test("new profiles expose nine stat slots and no fabricated badges", () => {
		expect(DEFAULT_PROFILE.statDisplays).toHaveLength(9);
		expect(DEFAULT_PROFILE.badges).toHaveLength(0);
		expect(DEFAULT_PROFILE.equippedSpell).toBeNull();
		expect(SPELLS).toHaveLength(8);
		if (DEFAULT_PROFILE.equippedSpell) {
			expect(DEFAULT_PROFILE.spellTokens).toContain(
				DEFAULT_PROFILE.equippedSpell
			);
		}
	});

	test("activity, run history, stars and leaderboards are bounded", () => {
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
		expect(DEFAULT_FEATURED_EVENT.multiplier).toBe(1);
		expect(DEFAULT_SEASON.passLevels).toBe(100);
	});

	test("season grades last 25 levels each", () => {
		expect(getSeasonLevelBadge(1).grade).toBe("Civilian Grade");
		expect(getSeasonLevelBadge(51).grade).toBe("Mercenary Grade");
		expect(getSeasonLevelBadge(100)).toEqual({
			grade: "Commando Grade",
			level: 100,
		});
		expect(getSeasonLevelBadge(0).level).toBe(1);
	});

	test("a level wears the parts TF2's Casual badge gives it", () => {
		expect(casualBadge(1)).toEqual({
			banner: 0,
			bullets: 0,
			level: 1,
			plates: 0,
			skin: 0,
			stars: 1,
			tier: 1,
		});
		// The last level of the first skin wears everything.
		expect(casualBadge(25)).toMatchObject({
			banner: 1,
			bullets: 4,
			plates: 3,
			skin: 0,
			stars: 5,
		});
		// A new tier of metal every 150 levels, starting bare again.
		expect(casualBadge(150)).toMatchObject({ skin: 5, stars: 5, tier: 1 });
		expect(casualBadge(151)).toMatchObject({ bullets: 0, skin: 6, tier: 2 });
		expect(casualBadge(312)).toMatchObject({ bullets: 2, stars: 2, tier: 3 });
	});

	test("a level outside the badge's range wears the nearest badge", () => {
		expect(casualBadge(CASUAL_BADGE_LEVELS + 400)).toEqual(
			casualBadge(CASUAL_BADGE_LEVELS)
		);
		expect(casualBadge(CASUAL_BADGE_LEVELS)).toMatchObject({
			skin: 47,
			tier: 8,
		});
		expect(casualBadge(0)).toEqual(casualBadge(1));
		expect(casualBadge(Number.NaN)).toEqual(casualBadge(1));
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
