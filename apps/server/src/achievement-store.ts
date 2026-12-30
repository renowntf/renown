import {
	ACHIEVEMENT_NEWS_MAX,
	type AchievementNumbers,
	type AchievementProgress,
	type AchievementStrike,
	achievementCoinKey,
	achievementProgress,
	achievementStrike,
	achievementTierXp,
	coinsToStrike,
	compareCoins,
	EMPTY_ACHIEVEMENT_NUMBERS,
	effectiveTunables,
	getCasualProgression,
	isAchievementCoin,
	type LoggedRobot,
	levelCoinNumbers,
	normalizeAdminContract,
	type RenownAdminConfig,
	robotsLoggedCount,
	type StruckCoin,
	stockMissionCounts,
	type TunableValues,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	inventoryFromProgress,
	nonNegativeNumber,
	type StoredServerProgress,
} from "./domain";
import { announceOnce, insertOnce, type RewardTaker } from "./lib/mongo-once";
import { isRecord } from "./lib/stored-values";
import { readLevels } from "./levels-store";
import { latestServerProgress } from "./progress-reads";
import { ROBOT_LOG } from "./robot-log-store";
import { Database } from "./services/database";
import { readCareerStats } from "./stat-totals-store";
import { seasonInForce } from "./tunables-store";

// Achievements: coins a merc strikes in four metals. The catalog and the
// rules live in `@renown/game-data` (achievements.ts, achievement-progress.ts);
// this module reads the numbers they are judged on and keeps the coins.
//
// The numbers are the ones game servers already report:
// - career stats from every game server added up, the MvM stats of the Stats
//   screen among them (readCareerStats in stat-totals-store.ts).
// - career level and spell tokens from `renown_server_progress`; the level
//   comes from all their XP (progress-reads.ts).
// - class levels, weapon levels, prestige and season stars from the levels
//   answer (levels-store.ts). A sync keeps its levels after it strikes coins,
//   so a class coin comes with the sync after the one that reached its goal.
// - missions cleared from the completed runs in `renown_run_sessions` and
//   from completed mission-clear contracts.
// - season medals from completed season contracts.
// - robots spotted from `renown_robot_log`: seen on the merc's waves.
//   Clearing a mission spots nothing by itself.
//
// `renown_achievement_coins` holds one document per merc and coin, keyed
// steamId:achievementId:tier. A coin is written once and never removed.
// `announcedAt` is set when a game server was told about it, which is when
// the server pays its XP. It is set in the same write that hands the coin
// out, so a coin is paid at most once, also when two servers sync at once.

export const ACHIEVEMENT_COINS = "renown_achievement_coins";

/** Most progress rows read for one merc: one per game server. */
const PROGRESS_LIMIT = 64;
/** Most coins read for one merc. The catalog has far fewer. */
const COIN_LIMIT = 1000;
/** Most robots read from one merc's robot log. */
const ROBOT_LIMIT = 5000;

export interface StoredAchievementCoin {
	_id: string;
	achievementId: string;
	announcedAt: Date | null;
	/** The game server that told the merc and paid the XP. */
	announcedBy: string | null;
	steamId: string;
	struckAt: Date;
	tier: number;
	/** The number the coin was struck at. */
	value: number;
	/** XP the game server was told to pay. 0 until it is announced. */
	xp: number;
}

/** What the admin configuration says about contracts achievements read. */
export interface AchievementContractRules {
	/** Mission-clear contract id to the mission it clears. */
	missionOf: ReadonlyMap<string, string>;
	/** Ids of the season contracts: each completed one is a medal. */
	seasonIds: ReadonlySet<string>;
}

export function achievementContractRules(
	config: RenownAdminConfig
): AchievementContractRules {
	const missionOf = new Map<string, string>();
	for (const entry of config.contracts) {
		if (!entry.id) {
			continue;
		}
		const contract = normalizeAdminContract(entry);
		// A bonus objective of a contract is not a clear of its own.
		if (
			contract.statKey === "missionsCompleted" &&
			contract.mission &&
			!contract.parent
		) {
			missionOf.set(contract.id, contract.mission);
		}
	}
	const seasonIds = new Set<string>();
	for (const entry of config.seasonContracts) {
		if (entry.id) {
			seasonIds.add(entry.id);
		}
	}
	return { missionOf, seasonIds };
}

/** What a merc's numbers are read with. */
export interface AchievementReading {
	rules: AchievementContractRules;
	/** The season in force: season stars count in it only. */
	seasonNumber: number;
	/** Admin's tunables: the XP of each metal, and how levels count. */
	values: TunableValues;
}

export function achievementReading(
	config: RenownAdminConfig,
	now: Date
): AchievementReading {
	return {
		rules: achievementContractRules(config),
		seasonNumber: seasonInForce(config, now).number,
		values: effectiveTunables(config),
	};
}

/** The ids of the contracts one progress row reports as completed. */
function completedContracts(row: unknown): string[] {
	const contracts = isRecord(row) ? row.contracts : undefined;
	if (!Array.isArray(contracts)) {
		return [];
	}
	return contracts.flatMap((contract) =>
		isRecord(contract) &&
		contract.completed === true &&
		typeof contract.id === "string"
			? [contract.id]
			: []
	);
}

/** The numbers a merc's achievements are judged on, from what is stored. */
export async function readAchievementNumbers(
	db: Db,
	steamId: string,
	{ rules, seasonNumber, values }: AchievementReading
): Promise<AchievementNumbers> {
	const [rows, clearedRuns, robotDocs, progress] = await Promise.all([
		db
			.collection<StoredServerProgress>("renown_server_progress")
			.find({ steamId })
			.limit(PROGRESS_LIMIT)
			.toArray(),
		db
			.collection("renown_run_sessions")
			.distinct("missionId", { completed: true, steamId }),
		db.collection(ROBOT_LOG).find({ steamId }).limit(ROBOT_LIMIT).toArray(),
		latestServerProgress(db, steamId),
	]);
	if (!progress && clearedRuns.length === 0 && robotDocs.length === 0) {
		return EMPTY_ACHIEVEMENT_NUMBERS;
	}
	const logged = robotDocs.flatMap((doc): LoggedRobot[] =>
		typeof doc.robotId === "string"
			? [{ giant: doc.giant === true, id: doc.robotId }]
			: []
	);

	const careerXp = nonNegativeNumber(progress?.xp?.career);
	const [stats, levels] = await Promise.all([
		readCareerStats(db, steamId, progress),
		readLevels(db, steamId, { latestCareerXp: careerXp, seasonNumber }, values),
	]);
	const spells = new Set<string>();
	const completed = new Set<string>();
	// One level from all their XP (progress-reads.ts), 0 before any.
	const careerLevel = progress ? getCasualProgression(careerXp).level : 0;
	for (const row of rows) {
		for (const spell of inventoryFromProgress(row).spellTokens) {
			spells.add(spell);
		}
		for (const id of completedContracts(row)) {
			completed.add(id);
		}
	}

	const cleared = new Set<string>();
	for (const missionId of clearedRuns) {
		if (typeof missionId === "string") {
			cleared.add(missionId);
		}
	}
	let medals = 0;
	for (const id of completed) {
		const mission = rules.missionOf.get(id);
		if (mission !== undefined) {
			cleared.add(mission);
		}
		if (rules.seasonIds.has(id)) {
			medals += 1;
		}
	}

	return {
		...levelCoinNumbers(levels),
		careerLevel,
		...stockMissionCounts(cleared),
		medals,
		robotsLogged: robotsLoggedCount(logged),
		spells: spells.size,
		stats,
	};
}

function coinOf(doc: unknown): StruckCoin | null {
	if (!isRecord(doc)) {
		return null;
	}
	const { achievementId, struckAt, tier } = doc;
	if (
		!(
			typeof achievementId === "string" &&
			typeof tier === "number" &&
			isAchievementCoin(achievementId, tier) &&
			struckAt instanceof Date &&
			Number.isFinite(struckAt.getTime())
		)
	) {
		return null;
	}
	return {
		achievementId,
		paid: doc.announcedAt instanceof Date,
		struckAt: struckAt.toISOString(),
		tier,
	};
}

/** The coins a merc has. Coins the catalog no longer has are left out. */
async function readCoins(db: Db, steamId: string): Promise<StruckCoin[]> {
	const docs = await db
		.collection(ACHIEVEMENT_COINS)
		.find({ steamId })
		.limit(COIN_LIMIT)
		.toArray();
	return docs.map(coinOf).filter((coin): coin is StruckCoin => coin !== null);
}

/** The standing of a merc with no linked Steam ID, or with nothing counted. */
export function emptyAchievementProgress(
	steamId: string | null
): AchievementProgress {
	return achievementProgress(steamId, EMPTY_ACHIEVEMENT_NUMBERS, []);
}

/** A merc's standing on every achievement. Reads only. */
export async function readAchievementProgress(
	db: Db,
	steamId: string,
	reading: AchievementReading
): Promise<AchievementProgress> {
	const [numbers, coins] = await Promise.all([
		readAchievementNumbers(db, steamId, reading),
		readCoins(db, steamId),
	]);
	return achievementProgress(steamId, numbers, coins);
}

/**
 * Strikes the coins a merc's numbers have earned, and hands out the coins
 * that no game server has announced yet: at most `ACHIEVEMENT_NEWS_MAX`,
 * lower metals first. The game server that gets a coin here pays its XP, and
 * no later call gets that coin again.
 */
export async function strikeAchievementCoins(
	db: Db,
	merc: RewardTaker,
	reading: AchievementReading,
	now: Date
): Promise<AchievementStrike[]> {
	const { steamId } = merc;
	const [numbers, coins] = await Promise.all([
		readAchievementNumbers(db, steamId, reading),
		readCoins(db, steamId),
	]);
	const collection = db.collection<StoredAchievementCoin>(ACHIEVEMENT_COINS);
	const coinId = (coin: { achievementId: string; tier: number }) =>
		`${steamId}:${achievementCoinKey(coin.achievementId, coin.tier)}`;

	const fresh = coinsToStrike(
		numbers,
		new Set(
			coins.map((coin) => achievementCoinKey(coin.achievementId, coin.tier))
		)
	);
	await Promise.all(
		fresh.map((coin) =>
			insertOnce(collection, coinId(coin), {
				achievementId: coin.achievementId,
				announcedAt: null,
				announcedBy: null,
				steamId,
				struckAt: now,
				tier: coin.tier,
				value: coin.value,
				xp: 0,
			})
		)
	);

	const waiting = [...coins.filter((coin) => !coin.paid), ...fresh]
		.sort(compareCoins)
		.slice(0, ACHIEVEMENT_NEWS_MAX);
	const strikes: AchievementStrike[] = [];
	for (const coin of waiting) {
		const struck = achievementStrike(coin.achievementId, coin.tier);
		if (!struck) {
			continue;
		}
		const news = {
			...struck,
			xp: achievementTierXp(coin.tier, reading.values) ?? struck.xp,
		};
		// Only the call that flips `announcedAt` hands the coin out.
		if (
			await announceOnce(collection, coinId(coin), now, merc, {
				xp: news.xp,
			})
		) {
			strikes.push(news);
		}
	}
	return strikes;
}

/**
 * Indexes for the achievement reads. The server creates them in the
 * background at start, like the timer indexes.
 */
export const ensureAchievementIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			database.run((db) =>
				db.collection(ACHIEVEMENT_COINS).createIndex({ steamId: 1 })
			),
			database.run((db) =>
				db
					.collection("renown_run_sessions")
					.createIndex({ steamId: 1, completed: 1 })
			),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} achievement indexes`
		);
	}
});
