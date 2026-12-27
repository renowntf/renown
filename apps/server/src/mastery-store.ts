import {
	CLASS_MASTERY,
	type ClassMasteryProgress,
	type ClassMasterySnapshot,
	classMasterySnapshot,
	classMasteryXp,
	DEFAULT_TUNABLES,
	MASTERY_NEWS_MAX,
	MASTERY_TRACKS,
	type MasteryContractState,
	type MasteryStrike,
	type MasteryTrackId,
	masteryProgressOf,
	masteryRankKey,
	masteryRanksDue,
	masteryStepsOf,
	masteryStrike,
	masteryTitles,
	parseMasteryContractId,
	type TunableValues,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { StoredServerProgress } from "./domain";
import { announceOnce, insertOnce, type RewardTaker } from "./lib/mongo-once";
import { isRecord } from "./lib/stored-values";
import { Database } from "./services/database";

// Class mastery: five ranks per class, each one a contract done as that class
// (see `@renown/game-data` class-mastery.ts and class-mastery-contracts.ts).
// The three charged robot tiers have a track each beside the nine classes
// (charge-mastery.ts); their ranks are kept here the same way, under the
// tier's id.
//
// Game servers track the mastery contracts like any other and report each
// merc's progress in their sync. A merc with rows from several game servers
// gets the best progress on each contract, so nothing is counted twice.
//
// Ranks go in order: a sync strikes at most one rank per class, the lowest
// one not held, and only when its contract is done. Ranks struck out of
// order before that rule are kept; the ranks below them still have to be
// done, and a held rank is skipped when the track reaches it.
//
// `renown_class_mastery` holds one document per merc and rank, keyed
// steamId:class:rank ("grand:1" for Grand Mercenary). A rank is written once
// and never removed, so a rank is kept even if a server's row goes away.
// `announcedAt` is set in the same write that hands the rank to a game
// server, which then pays its XP: a rank is paid at most once.

export const CLASS_MASTERY_RANKS = "renown_class_mastery";

/** Most progress rows read for one merc: one per game server. */
const PROGRESS_LIMIT = 64;
/** Most ranks read for one merc. There are 61. */
const RANK_LIMIT = 200;

export interface StoredMasteryRank {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	classId: string;
	rank: number;
	steamId: string;
	struckAt: Date;
	/** XP the game server was told to pay. 0 until it is announced. */
	xp: number;
}

/** A merc's standing on class mastery, as the API answers it. */
export interface ClassMasteryStanding {
	classMastery: ClassMasterySnapshot;
	/** Classes at Rank V, without the charged robot tiers. */
	masters: number;
	steamId: string | null;
	/** When each rank was struck, keyed class:rank. */
	struckAt: Record<string, string>;
	/** Best title per class, then Grand Mercenary: "Pyro Master". */
	titles: string[];
}

/** The best progress on each mastery contract across the merc's rows. */
export function masteryContractsFromRows(
	rows: readonly unknown[]
): Map<string, MasteryContractState> {
	const best = new Map<string, MasteryContractState>();
	for (const row of rows) {
		const contracts = isRecord(row) ? row.contracts : undefined;
		if (!Array.isArray(contracts)) {
			continue;
		}
		for (const contract of contracts) {
			if (
				!(isRecord(contract) && typeof contract.id === "string") ||
				parseMasteryContractId(contract.id) === null
			) {
				continue;
			}
			const progress =
				typeof contract.progress === "number" &&
				Number.isFinite(contract.progress)
					? Math.max(0, Math.floor(contract.progress))
					: 0;
			const completed = contract.completed === true;
			const seen = best.get(contract.id);
			best.set(contract.id, {
				completed: completed || (seen?.completed ?? false),
				progress: Math.max(progress, seen?.progress ?? 0),
			});
		}
	}
	return best;
}

async function readMasteryContracts(
	db: Db,
	steamId: string
): Promise<Map<string, MasteryContractState>> {
	const rows = await db
		.collection<StoredServerProgress>("renown_server_progress")
		.find({ steamId })
		.limit(PROGRESS_LIMIT)
		.toArray();
	return masteryContractsFromRows(rows);
}

async function readRanks(db: Db, steamId: string) {
	return db
		.collection<StoredMasteryRank>(CLASS_MASTERY_RANKS)
		.find({ steamId })
		.limit(RANK_LIMIT)
		.toArray();
}

/**
 * The snapshot with every struck rank kept: a rank once struck shows as done
 * even when no game server reports its contract any more.
 */
export function withStruckRanks(
	snapshot: ClassMasterySnapshot,
	struck: readonly { classId: string; rank: number }[]
): ClassMasterySnapshot {
	const merged: Partial<Record<MasteryTrackId, ClassMasteryProgress>> = {
		...snapshot,
	};
	for (const definition of MASTERY_TRACKS) {
		const kept = new Set(
			struck
				.filter((entry) => entry.classId === definition.id)
				.map((entry) => entry.rank)
		);
		if (kept.size === 0) {
			continue;
		}
		const steps = masteryStepsOf(definition, merged[definition.id]).map(
			(step, index) =>
				kept.has(index + 1)
					? { done: true, progress: definition.steps[index]?.goal ?? 0 }
					: step
		);
		merged[definition.id] = masteryProgressOf(steps);
	}
	return merged;
}

/** The standing of a merc with no linked Steam ID. */
export function emptyClassMastery(
	steamId: string | null
): ClassMasteryStanding {
	return { classMastery: {}, masters: 0, steamId, struckAt: {}, titles: [] };
}

/** A merc's class mastery. Reads only. */
export async function readClassMastery(
	db: Db,
	steamId: string
): Promise<ClassMasteryStanding> {
	const [contracts, ranks] = await Promise.all([
		readMasteryContracts(db, steamId),
		readRanks(db, steamId),
	]);
	const classMastery = withStruckRanks(classMasterySnapshot(contracts), ranks);
	// Titles come from struck ranks only: a contract done above an open rank
	// gives nothing until the ranks below it are held.
	const held = new Set(
		ranks.map((entry) => masteryRankKey(entry.classId, entry.rank))
	);
	const struckAt: Record<string, string> = {};
	for (const entry of ranks) {
		if (entry.struckAt instanceof Date) {
			struckAt[masteryRankKey(entry.classId, entry.rank)] =
				entry.struckAt.toISOString();
		}
	}
	return {
		classMastery,
		masters: CLASS_MASTERY.filter((definition) =>
			masteryStepsOf(definition, classMastery[definition.id]).every(
				(step) => step.done
			)
		).length,
		steamId,
		struckAt,
		titles: masteryTitles(held),
	};
}

/** What a sync's strike answers: the news to pay, and every rank held. */
export interface MasteryStrikeNews {
	/** Every rank the merc holds after this call, "pyro:3", "grand:1". */
	held: string[];
	strikes: MasteryStrike[];
}

/**
 * Strikes the next rank of each track whose contract is done (one per track,
 * in order) and hands out the ones no game server has announced: at most
 * `MASTERY_NEWS_MAX`, lower ranks first. The game server that gets a rank
 * here pays its XP; no later call gets it.
 */
export async function strikeMasteryRanks(
	db: Db,
	merc: RewardTaker,
	now: Date,
	/** Admin's tunables: the XP of each rank. */
	values: TunableValues = DEFAULT_TUNABLES
): Promise<MasteryStrikeNews> {
	const { steamId } = merc;
	const [contracts, ranks] = await Promise.all([
		readMasteryContracts(db, steamId),
		readRanks(db, steamId),
	]);
	const collection = db.collection<StoredMasteryRank>(CLASS_MASTERY_RANKS);
	const docId = (key: string) => `${steamId}:${key}`;
	const struck = new Set(
		ranks.map((entry) => masteryRankKey(entry.classId, entry.rank))
	);
	const fresh = masteryRanksDue(classMasterySnapshot(contracts), struck);
	await Promise.all(
		fresh.map((key) => {
			const [classId, rankText] = key.split(":");
			return insertOnce(collection, docId(key), {
				announcedAt: null,
				announcedBy: null,
				classId: classId ?? "",
				rank: Number(rankText),
				steamId,
				struckAt: now,
				xp: 0,
			});
		})
	);

	const waiting = [
		...ranks
			.filter((entry) => !(entry.announcedAt instanceof Date))
			.map((entry) => masteryRankKey(entry.classId, entry.rank)),
		...fresh,
	];
	// Lower ranks first, so Rank I is announced before Rank II.
	waiting.sort(
		(a, b) =>
			Number(a.split(":")[1]) - Number(b.split(":")[1]) || a.localeCompare(b)
	);
	const strikes: MasteryStrike[] = [];
	// One rank per class per answer: a rank left waiting by a lost answer
	// goes out first, the one above it with the next sync.
	const told = new Set<string>();
	for (const key of waiting) {
		const struck = masteryStrike(key);
		if (!struck || told.has(struck.classId)) {
			continue;
		}
		if (strikes.length >= MASTERY_NEWS_MAX) {
			break;
		}
		const news = { ...struck, xp: classMasteryXp(key, values) ?? struck.xp };
		// Only the call that flips `announcedAt` hands the rank out.
		if (
			await announceOnce(collection, docId(key), now, merc, { xp: news.xp })
		) {
			told.add(struck.classId);
			strikes.push(news);
		}
	}
	return { held: [...struck, ...fresh], strikes };
}

/** Index for the mastery reads, created in the background at start. */
export const ensureMasteryIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => db.collection(CLASS_MASTERY_RANKS).createIndex({ steamId: 1 }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the class mastery index")
			),
			Effect.orElseSucceed(() => "")
		);
});
