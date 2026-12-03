// Where a merc stands on the achievements, as the API answers it, and the
// rules the API and the game server share for striking a coin.
//
// The catalog is in achievements.ts. This file never changes it: it only
// reads the goals, the tier XP and the titles from there.
//
// - A coin is one tier of one achievement. It is struck once and stays
//   struck, also when the number it was judged on drops later.
// - The tier's XP is paid in game, once, when a game server announces the
//   coin to the merc. Until then the coin's XP counts as pending.

import {
	ACHIEVEMENT_COIN_COUNT,
	ACHIEVEMENT_TIERS,
	ACHIEVEMENTS,
	type AchievementDefinition,
	type AchievementSource,
	type AchievementTierId,
	achievementState,
} from "./achievements";
import { positiveWhole } from "./lib/numbers";
import { MVM_MISSIONS } from "./mvm-missions";
import { MVM_ROBOTS_GENERATED } from "./mvm-robots.generated";
import type { CatalogStatKey } from "./mvm-stats";

/** The most coins one sync answer announces. The rest wait for the next. */
export const ACHIEVEMENT_NEWS_MAX = 8;

/**
 * The most coins one sync answer hands a plugin that sums them up in one
 * chat line (it sends `achievementBatch`): every coin there is, so a merc
 * whose past stats earn many coins at once is paid for all of them at once.
 */
export const ACHIEVEMENT_BATCH_MAX = ACHIEVEMENT_COIN_COUNT;

/** The numbers every achievement is judged on, for one merc. */
export interface AchievementNumbers {
	careerLevel: number;
	/** Mann Co. maps with at least one stock mission cleared. */
	mapStamps: number;
	/** Season contracts completed. */
	medals: number;
	/** Different stock missions cleared. */
	missionsCleared: number;
	/** Robots of the roster logged in the Collector's Book. */
	robotsLogged: number;
	/** Different spell tokens held. */
	spells: number;
	/** Career stats and the MvM catalog stats (mvm-stats.ts) a coin reads. */
	stats: Readonly<Partial<Record<CatalogStatKey, number>>>;
	/** Class coins (achievements/classes.ts). Absent counts as 0. */
	classLevels?: Readonly<Partial<Record<string, number>>>;
	prestige?: number;
	quartermaster?: Readonly<Partial<Record<string, number>>>;
	seasonStars?: number;
}

export const EMPTY_ACHIEVEMENT_NUMBERS: AchievementNumbers = {
	careerLevel: 0,
	mapStamps: 0,
	medals: 0,
	missionsCleared: 0,
	robotsLogged: 0,
	spells: 0,
	stats: {},
};

/** The number one achievement is judged on, in its own unit. */
export function achievementValue(
	source: AchievementSource,
	numbers: AchievementNumbers
): number {
	switch (source.kind) {
		case "stat": {
			const scale =
				typeof source.scale === "number" && source.scale > 0 ? source.scale : 1;
			return positiveWhole(positiveWhole(numbers.stats[source.stat]) / scale);
		}
		case "career-level":
			return positiveWhole(numbers.careerLevel);
		case "map-stamps":
			return positiveWhole(numbers.mapStamps);
		case "medals":
			return positiveWhole(numbers.medals);
		case "missions-cleared":
			return positiveWhole(numbers.missionsCleared);
		case "robots-logged":
			return positiveWhole(numbers.robotsLogged);
		case "spells":
			return positiveWhole(numbers.spells);
		case "class-level":
			return positiveWhole(numbers.classLevels?.[source.classId]);
		case "quartermaster":
			return positiveWhole(numbers.quartermaster?.[source.classId]);
		case "prestige":
			return positiveWhole(numbers.prestige);
		case "season-stars":
			return positiveWhole(numbers.seasonStars);
		default:
			return 0;
	}
}

/** A run reports its mission as the popfile name in this form. */
function runMissionId(popfile: string): string {
	return popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-");
}

const STOCK_MISSION_MAPS: ReadonlyMap<string, string> = new Map(
	MVM_MISSIONS.map((mission): [string, string] => [
		runMissionId(mission.popfile),
		mission.mapId,
	])
);

/**
 * Counts the stock Mann Co. missions among the missions a merc cleared, and
 * the maps they are on. Other missions, such as Workshop ones, do not count.
 */
export function stockMissionCounts(clearedMissionIds: Iterable<string>): {
	mapStamps: number;
	missionsCleared: number;
} {
	const missions = new Set<string>();
	const maps = new Set<string>();
	for (const id of clearedMissionIds) {
		const key = runMissionId(id);
		const mapId = STOCK_MISSION_MAPS.get(key);
		if (mapId !== undefined) {
			missions.add(key);
			maps.add(mapId);
		}
	}
	return { mapStamps: maps.size, missionsCleared: missions.size };
}

/** A robot of a merc's robot log, as far as the Collector's Book needs it. */
export interface LoggedRobot {
	giant: boolean;
	id: string;
}

const ROSTER_IDS: ReadonlySet<string> = new Set(
	MVM_ROBOTS_GENERATED.map((robot) => robot.id)
);

/**
 * Counts the robots of the roster a merc has logged in the Collector's Book.
 * A robot is logged once the merc cleared a mission that sends it, or once a
 * game server reported it in the merc's robot log. The roster lists a giant
 * with no name of its own as "giant-<class>", where the log has the class id
 * and the giant flag.
 */
export function robotsLoggedCount(
	clearedMissionIds: Iterable<string>,
	logged: Iterable<LoggedRobot>
): number {
	const cleared = new Set<string>();
	for (const id of clearedMissionIds) {
		cleared.add(runMissionId(id));
	}
	const met = new Set<string>();
	for (const robot of logged) {
		const giantId = `giant-${robot.id}`;
		met.add(robot.giant && ROSTER_IDS.has(giantId) ? giantId : robot.id);
	}
	let count = 0;
	for (const robot of MVM_ROBOTS_GENERATED) {
		if (
			met.has(robot.id) ||
			robot.missions.some((sighting) =>
				cleared.has(runMissionId(sighting.missionId))
			)
		) {
			count += 1;
		}
	}
	return count;
}

// ---------- Coins ----------

const ACHIEVEMENT_BY_ID: ReadonlyMap<string, AchievementDefinition> = new Map(
	ACHIEVEMENTS.map((definition): [string, AchievementDefinition] => [
		definition.id,
		definition,
	])
);
const ACHIEVEMENT_ORDER: ReadonlyMap<string, number> = new Map(
	ACHIEVEMENTS.map((definition, index): [string, number] => [
		definition.id,
		index,
	])
);

export function findAchievement(id: string): AchievementDefinition | undefined {
	return ACHIEVEMENT_BY_ID.get(id);
}

/** A coin that exists in the catalog: a known achievement and tier 0 to 3. */
export function isAchievementCoin(
	achievementId: string,
	tier: number
): boolean {
	return (
		ACHIEVEMENT_BY_ID.has(achievementId) &&
		Number.isInteger(tier) &&
		tier >= 0 &&
		tier < ACHIEVEMENT_TIERS.length
	);
}

/** The key of one coin: "tank-buster:2". */
export function achievementCoinKey(
	achievementId: string,
	tier: number
): string {
	return `${achievementId}:${tier}`;
}

/** One coin of one merc, as it is stored. */
export interface StruckCoin {
	achievementId: string;
	/** True once a game server announced it, which is when its XP is paid. */
	paid: boolean;
	/** ISO date the coin was first struck. */
	struckAt: string;
	/** 0 to 3: Gravel to Australium. */
	tier: number;
}

/** A coin by catalog order, lower tiers first: the order coins are told in. */
export function compareCoins(
	a: { achievementId: string; tier: number },
	b: { achievementId: string; tier: number }
): number {
	return (
		a.tier - b.tier ||
		(ACHIEVEMENT_ORDER.get(a.achievementId) ?? 0) -
			(ACHIEVEMENT_ORDER.get(b.achievementId) ?? 0)
	);
}

/**
 * The coins a merc's numbers have earned that are not struck yet. `struck`
 * holds the keys of the coins the merc already has.
 */
export function coinsToStrike(
	numbers: AchievementNumbers,
	struck: ReadonlySet<string>
): { achievementId: string; tier: number; value: number }[] {
	const coins: { achievementId: string; tier: number; value: number }[] = [];
	for (const definition of ACHIEVEMENTS) {
		const value = achievementValue(definition.source, numbers);
		const reached = achievementState(definition, value).tier;
		for (let tier = 0; tier <= reached; tier++) {
			if (!struck.has(achievementCoinKey(definition.id, tier))) {
				coins.push({ achievementId: definition.id, tier, value });
			}
		}
	}
	return coins.sort(compareCoins);
}

/** What a game server tells a merc about one new coin. */
export interface AchievementStrike {
	/** The achievement id. */
	id: string;
	/** The metal: "Bronze". */
	label: string;
	/** The achievement's name: "Tank Buster". */
	name: string;
	tier: number;
	tierId: AchievementTierId;
	/** The title the coin also pays. Empty below Australium. */
	title: string;
	/** XP the game server pays for it. */
	xp: number;
}

/** The news of one coin, or null for a coin the catalog does not have. */
export function achievementStrike(
	achievementId: string,
	tier: number
): AchievementStrike | null {
	const definition = ACHIEVEMENT_BY_ID.get(achievementId);
	const metal = ACHIEVEMENT_TIERS[tier];
	if (!(definition && metal && Number.isInteger(tier))) {
		return null;
	}
	return {
		id: definition.id,
		label: metal.label,
		name: definition.name,
		tier,
		tierId: metal.id,
		title: tier === ACHIEVEMENT_TIERS.length - 1 ? definition.title : "",
		xp: metal.xp,
	};
}

// ---------- The answer of the API ----------

/** Where one achievement stands for one merc. */
export interface AchievementProgressEntry {
	id: string;
	/** The next goal, or null once the Australium coin is struck. */
	next: number | null;
	/**
	 * The date each coin was struck, Gravel to Australium. Null for a coin
	 * that is not struck yet, or is reached and waits for the next sync.
	 */
	struckAt: [string | null, string | null, string | null, string | null];
	/** -1 before Gravel, then 0 to 3 for the metal reached. */
	tier: number;
	value: number;
}

export interface AchievementProgress {
	/** One entry per achievement, in catalog order. */
	achievements: AchievementProgressEntry[];
	/** Coins the merc has reached. */
	coins: number;
	/** Coins reached per metal, Gravel to Australium. */
	coinsByTier: [number, number, number, number];
	/** Coins there are to strike in total. */
	coinsTotal: number;
	/** Null for an account with no linked Steam ID. */
	steamId: string | null;
	/** Titles of the Australium coins reached, in catalog order. */
	titles: string[];
	/** XP already paid in game for coins. */
	xpEarned: number;
	/** XP of coins reached that a game server has not paid yet. */
	xpPending: number;
}

/**
 * A merc's standing on every achievement. The tier is the highest reached by
 * today's numbers or by a coin struck before, so a coin is never lost.
 */
export function achievementProgress(
	steamId: string | null,
	numbers: AchievementNumbers,
	coins: readonly StruckCoin[]
): AchievementProgress {
	const stored = new Map<string, StruckCoin>();
	for (const coin of coins) {
		if (isAchievementCoin(coin.achievementId, coin.tier)) {
			stored.set(achievementCoinKey(coin.achievementId, coin.tier), coin);
		}
	}
	const coinsByTier: AchievementProgress["coinsByTier"] = [0, 0, 0, 0];
	const titles: string[] = [];
	let xpEarned = 0;
	let xpPending = 0;
	const achievements = ACHIEVEMENTS.map(
		(definition): AchievementProgressEntry => {
			const value = achievementValue(definition.source, numbers);
			let tier = achievementState(definition, value).tier;
			const struckAt: AchievementProgressEntry["struckAt"] = [
				null,
				null,
				null,
				null,
			];
			for (const [index] of ACHIEVEMENT_TIERS.entries()) {
				const coin = stored.get(achievementCoinKey(definition.id, index));
				if (coin) {
					struckAt[index] = coin.struckAt;
					tier = Math.max(tier, index);
				}
			}
			for (const [index, metal] of ACHIEVEMENT_TIERS.entries()) {
				if (index > tier) {
					break;
				}
				coinsByTier[index] = (coinsByTier[index] ?? 0) + 1;
				if (stored.get(achievementCoinKey(definition.id, index))?.paid) {
					xpEarned += metal.xp;
				} else {
					xpPending += metal.xp;
				}
			}
			const top = ACHIEVEMENT_TIERS.length - 1;
			if (tier >= top && !titles.includes(definition.title)) {
				titles.push(definition.title);
			}
			return {
				id: definition.id,
				next: tier >= top ? null : (definition.goals[tier + 1] ?? null),
				struckAt,
				tier,
				value,
			};
		}
	);
	return {
		achievements,
		coins: coinsByTier.reduce((sum, count) => sum + count, 0),
		coinsByTier,
		coinsTotal: ACHIEVEMENT_COIN_COUNT,
		steamId,
		titles,
		xpEarned,
		xpPending,
	};
}
