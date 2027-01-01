import {
	effectiveTunables,
	isLevelClass,
	type LevelBoardEntry,
	type LevelBoardMerc,
	type LevelBoardScope,
	levelBoard,
	levelTuningWith,
	type TunableValues,
	weaponsOfClass,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Db } from "mongodb";

import { LEVELS_COLLECTION, levelFiguresOf } from "./levels-store";
import { orDefault } from "./lib/or-default";
import { isRecord } from "./lib/stored-values";
import { CLASS_MASTERY_RANKS } from "./mastery-store";
import { Database } from "./services/database";
import { readBoardSummaries } from "./steam-friends";
import { readRenownConfig } from "./store";
import {
	carriedOf,
	countsOf,
	WEAPON_MASTERY_COLLECTION,
} from "./weapon-mastery-store";

// Level leaderboards: scopes "class", "classes", "weapon" and "quartermaster"
// of GET /api/renown/leaderboards. The ranking rules are in
// `@renown/game-data` level-boards.ts; this file reads what they rank from:
// class XP and seconds (renown_levels), weapon counts (renown_weapon_mastery)
// and class mastery ranks (renown_class_mastery).
//
// Names: game servers only know a merc's Steam ID, so the board's mercs get
// their Steam profile name (steam-friends.ts, cached), like the community
// goal board, and "Steam <last 6 digits>" when Steam says nothing.
//
// Country filter: the country leaderboards builder adds a generic filter
// for every board (none is on disk yet). Every entry here carries steamId,
// so it applies to these boards the same way; see the note in
// readLevelBoard for where it goes.

/** Most merc documents one board reads. Past it the board leaves out mercs
 * it never looked at, so it stays far above the number of players. */
export const LEVEL_BOARD_READ_LIMIT = 50_000;

const STEAM_ID = /^[0-9]{17}$/;

export interface LevelBoardTarget {
	classId?: string;
	weaponId?: string;
}

function steamIdOf(doc: unknown): string | null {
	if (!isRecord(doc)) {
		return null;
	}
	const id = typeof doc.steamId === "string" ? doc.steamId : doc._id;
	return typeof id === "string" && STEAM_ID.test(id) ? id : null;
}

function fallbackName(steamId: string): string {
	return `Steam ${steamId.slice(-6)}`;
}

/** The weapons whose counts a board needs. */
function weaponIdsFor(
	scope: LevelBoardScope,
	target: LevelBoardTarget
): string[] {
	if (scope === "weapon") {
		return target.weaponId ? [target.weaponId] : [];
	}
	if (scope === "quartermaster" && isLevelClass(target.classId)) {
		return weaponsOfClass(target.classId).map((weapon) => weapon.id);
	}
	return [];
}

/** Each merc's class XP and seconds over all their game servers. */
export async function readClassMercs(db: Db): Promise<LevelBoardMerc[]> {
	const docs = await db
		.collection(LEVELS_COLLECTION)
		.find({}, { projection: { servers: 1, steamId: 1 } })
		.limit(LEVEL_BOARD_READ_LIMIT)
		.toArray();
	return docs.flatMap((doc): LevelBoardMerc[] => {
		const steamId = steamIdOf(doc);
		if (!steamId) {
			return [];
		}
		const figures = levelFiguresOf(doc, null);
		return [
			{
				classSeconds: figures.classSeconds,
				classXp: figures.classXp,
				displayName: fallbackName(steamId),
				steamId,
			},
		];
	});
}

/** Each merc's counts of the given weapons only, or of every weapon. */
export async function readWeaponMercs(
	db: Db,
	weaponIds: readonly string[] | "all"
): Promise<LevelBoardMerc[]> {
	if (weaponIds.length === 0) {
		return [];
	}
	const projection: Record<string, 1> = { steamId: 1 };
	if (weaponIds === "all") {
		projection.carried = 1;
		projection.counts = 1;
	}
	for (const id of weaponIds === "all" ? [] : weaponIds) {
		projection[`carried.${id}`] = 1;
		projection[`counts.${id}`] = 1;
	}
	const docs = await db
		.collection(WEAPON_MASTERY_COLLECTION)
		.find({}, { projection })
		.limit(LEVEL_BOARD_READ_LIMIT)
		.toArray();
	return docs.flatMap((doc): LevelBoardMerc[] => {
		const steamId = steamIdOf(doc);
		const weaponCounts = countsOf(doc);
		if (!steamId || Object.keys(weaponCounts).length === 0) {
			return [];
		}
		return [
			{
				displayName: fallbackName(steamId),
				steamId,
				weaponCarried: carriedOf(doc),
				weaponCounts,
			},
		];
	});
}

/** The highest class mastery rank of each merc in one class, 0 to 5. */
async function readMasteryRanks(
	db: Db,
	classId: string,
	steamIds: readonly string[]
): Promise<Map<string, number>> {
	const ranks = new Map<string, number>();
	if (steamIds.length === 0) {
		return ranks;
	}
	const rows = await db
		.collection(CLASS_MASTERY_RANKS)
		.find(
			{ classId, steamId: { $in: [...steamIds] } },
			{ projection: { rank: 1, steamId: 1 } }
		)
		// Five ranks a class at most.
		.limit(steamIds.length * 5)
		.toArray();
	for (const row of rows) {
		const steamId = typeof row.steamId === "string" ? row.steamId : "";
		const rank =
			typeof row.rank === "number" && Number.isFinite(row.rank) ? row.rank : 0;
		if (steamId && rank > (ranks.get(steamId) ?? 0)) {
			ranks.set(steamId, Math.min(5, Math.floor(rank)));
		}
	}
	return ranks;
}

/**
 * One level board, names included. Empty for an unknown class or weapon
 * (the route refuses those before it gets here).
 */
export async function readLevelBoard(
	db: Db,
	scope: LevelBoardScope,
	target: LevelBoardTarget,
	values: TunableValues,
	now: number,
	/** Only these mercs (a country or region filter). */
	only?: readonly string[]
): Promise<LevelBoardEntry[]> {
	const tuning = levelTuningWith(values);
	const weaponIds = weaponIdsFor(scope, target);
	let mercs =
		weaponIds.length > 0
			? await readWeaponMercs(db, weaponIds)
			: await readClassMercs(db);
	// The filter goes before levelBoard ranks and cuts them, so the top 50
	// are that country's or region's own.
	if (only) {
		const kept = new Set(only);
		mercs = mercs.filter((merc) => kept.has(merc.steamId));
	}
	let board = levelBoard(scope, target, mercs, tuning) ?? [];
	if (scope === "class" && target.classId && board.length > 0) {
		// Ranks only show, they never order: read them for the board's mercs
		// and rank those again with them.
		const shown = new Set(board.map((entry) => entry.steamId));
		const ranks = await readMasteryRanks(db, target.classId, [...shown]);
		mercs = mercs
			.filter((merc) => shown.has(merc.steamId))
			.map((merc) => ({
				...merc,
				masteryRanks: {
					[target.classId as string]: ranks.get(merc.steamId) ?? 0,
				},
			}));
		board = levelBoard(scope, target, mercs, tuning) ?? [];
	}
	if (board.length === 0) {
		return board;
	}
	// A Steam failure keeps the fallback names, never costs the board.
	const names = await readBoardSummaries(
		board.map((entry) => entry.steamId),
		now
	).catch(() => new Map<string, { displayName: string }>());
	return board.map((entry) => ({
		...entry,
		displayName: names.get(entry.steamId)?.displayName || entry.displayName,
	}));
}

/** Whether a scope's class or weapon is known (an unknown one answers 400). */
export function isLevelBoardTarget(
	scope: LevelBoardScope,
	target: LevelBoardTarget
): boolean {
	return levelBoard(scope, target, []) !== null;
}

/** A level board for the public route; empty while Mongo is unavailable. */
export const readLevelBoardEntries = Effect.fn("readLevelBoardEntries")(
	function* (
		scope: LevelBoardScope,
		target: LevelBoardTarget,
		only?: readonly string[]
	) {
		const database = yield* Database;
		const values = effectiveTunables(yield* readRenownConfig);
		const now = yield* Clock.currentTimeMillis;
		return yield* database
			.run((db) => readLevelBoard(db, scope, target, values, now, only))
			.pipe(orDefault((): LevelBoardEntry[] => []));
	}
);
