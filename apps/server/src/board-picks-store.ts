// The picker answers beside the gate (game-data board-answers.ts): which mercs
// have a records page, which level boards and which boards of one mission
// track hold a row. Each is one read for every option, so the site never
// asks once per option. A failed read answers no rows.

import {
	BOARD_GATE_KEEP_MS,
	type BoardPick,
	effectiveTunables,
	LEVEL_CLASSES,
	type LevelBoardMerc,
	type LevelBoardScope,
	type LevelPicksAnswer,
	levelBoard,
	levelTuningWith,
	NO_LEVEL_PICKS,
	TIMER_ALL_TIME,
	TIMER_CATEGORIES,
	type TimerPlayer,
	type TimerTrack,
	weaponById,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import { readClassMercs, readWeaponMercs } from "./level-boards-store";
import { LEVELS_COLLECTION } from "./levels-store";
import { orDefault } from "./lib/or-default";
import { rowsIn } from "./rows-in";
import { Database } from "./services/database";
import { readSummaries } from "./steam-friends";
import { readRenownConfig } from "./store";
import { TIMER_PBS } from "./timer-store";
import { WEAPON_MASTERY_COLLECTION } from "./weapon-mastery-store";

/** Where a merc's Renown account and play are kept: the Steam sign-in of the
 *  account (Better Auth's), an enlistment that signed in with Steam, and a
 *  game server's report of the merc. */
const ACCOUNTS = "account";
const ENLISTMENTS = "renown_enlistments";
const SERVER_PROGRESS = "renown_server_progress";

/** The mercs among `steamIds` with a /records/player page: every merc with a
 *  Renown account, signed in or enlisted with Steam or reported by a game
 *  server (signing in enlists nobody while play is open), every
 *  merc on a class or weapon level board, and every merc with a timed run (12 Dec 2026: one page for a merc, their own and the
 *  public one, so it no longer waits for a timed run). MvM stat sheets alone
 *  open nothing: a merc who has them was reported by a game server anyway. */
export const readMercPages = Effect.fn("readMercPages")(
	function* (steamIds: readonly string[]) {
		if (steamIds.length === 0) {
			return [];
		}
		const database = yield* Database;
		const filter = { steamId: { $in: [...steamIds] } };
		const found = yield* database.run(async (db) => {
			const lists = await Promise.all([
				db.collection(ACCOUNTS).distinct("accountId", {
					accountId: { $in: [...steamIds] },
					providerId: "steam",
				}),
				...[
					TIMER_PBS,
					ENLISTMENTS,
					SERVER_PROGRESS,
					LEVELS_COLLECTION,
					WEAPON_MASTERY_COLLECTION,
				].map((name) => db.collection(name).distinct("steamId", filter)),
			]);
			return new Set<unknown>(lists.flat());
		});
		return steamIds.filter((id) => found.has(id));
	},
	orDefault((): string[] => [])
);

/** The name a merc with a page but no timed run goes by: their enlistment's
 *  name, else the name of their latest run, else null. */
export const readMercName = Effect.fn("readMercName")(
	function* (steamId: string) {
		const database = yield* Database;
		return yield* database.run(async (db) => {
			const enlisted = await db
				.collection<{ name?: unknown; steamId?: unknown }>(ENLISTMENTS)
				.findOne({ steamId });
			if (typeof enlisted?.name === "string" && enlisted.name.trim()) {
				return enlisted.name;
			}
			const [latest] = await db
				.collection<{ displayName?: unknown; steamId?: unknown }>(
					"renown_run_sessions"
				)
				.find({ steamId })
				.sort({ syncedAt: -1 })
				.limit(1)
				.toArray();
			return typeof latest?.displayName === "string" &&
				latest.displayName.trim()
				? latest.displayName
				: null;
		});
	},
	orDefault((): string | null => null)
);

/** A merc with a page and no timed run yet: the player answer with no
 *  personal best and no ranking. Null for a merc with no page. */
export const readUntimedMerc = Effect.fn("readUntimedMerc")(function* (
	steamId: string
) {
	if ((yield* readMercPages([steamId])).length === 0) {
		return null;
	}
	// A merc known only from a level board goes by their Steam name, as on
	// the board; a Steam failure leaves "Mercenary".
	const now = yield* Clock.currentTimeMillis;
	const named =
		(yield* readMercName(steamId)) ??
		(yield* Effect.promise(() =>
			readSummaries([steamId], now).catch(
				() => new Map<string, { displayName: string }>()
			)
		)).get(steamId)?.displayName;
	const player: TimerPlayer = {
		displayName: named || "Mercenary",
		personalBests: [],
		ranking: null,
		seasonRanking: null,
		steamId,
	};
	return player;
});

/** The squad sizes of one mission track that hold a time, for all time and
 *  each of these seasons. */
export const readBoardPicks = Effect.fn("readBoardPicks")(function* (
	missionId: string,
	track: TimerTrack,
	seasonIds: readonly string[]
) {
	const periods = new Set([TIMER_ALL_TIME, ...seasonIds]);
	const boards = [...periods].flatMap((period) =>
		TIMER_CATEGORIES.map((category): BoardPick => ({ category, period }))
	);
	const found = yield* Effect.all(
		boards.map((board) =>
			rowsIn({
				collection: TIMER_PBS,
				filter: { ...board, missionId, track },
			})
		),
		{ concurrency: "unbounded" }
	);
	return boards.filter((_, index) => found[index]);
});

/** The ids of a picker whose board ranks at least one merc. */
function idsWithRows(
	ids: readonly string[],
	board: (id: string) => readonly unknown[] | null
): string[] {
	return ids.filter((id) => (board(id)?.length ?? 0) > 0);
}

/** Which level boards rank at least one merc, by the same rules as the
 *  boards themselves (game-data level-boards.ts). */
export function levelPicksOf(
	classMercs: readonly LevelBoardMerc[],
	weaponMercs: readonly LevelBoardMerc[],
	board: (
		scope: LevelBoardScope,
		target: { classId?: string; weaponId?: string },
		mercs: readonly LevelBoardMerc[]
	) => readonly unknown[] | null
): LevelPicksAnswer {
	const classIds = LEVEL_CLASSES.map((entry) => entry.id);
	const weaponIds = [
		...new Set(
			weaponMercs.flatMap((merc) => Object.keys(merc.weaponCounts ?? {}))
		),
	].filter((id) => weaponById(id) !== undefined);
	return {
		class: idsWithRows(classIds, (classId) =>
			board("class", { classId }, classMercs)
		),
		classes: (board("classes", {}, classMercs)?.length ?? 0) > 0,
		quartermaster: idsWithRows(classIds, (classId) =>
			board("quartermaster", { classId }, weaponMercs)
		),
		weapon: idsWithRows(weaponIds, (weaponId) =>
			board("weapon", { weaponId }, weaponMercs)
		),
	};
}

/** The level boards with rows, read once for every picker option. */
const readLevelPicksNow = Effect.fn("readLevelPicksNow")(function* () {
	const database = yield* Database;
	const tuning = levelTuningWith(effectiveTunables(yield* readRenownConfig));
	const [classMercs, weaponMercs] = yield* database.run((db) =>
		Promise.all([readClassMercs(db), readWeaponMercs(db, "all")])
	);
	return levelPicksOf(classMercs, weaponMercs, (scope, target, mercs) =>
		levelBoard(scope, target, mercs, tuning)
	);
});

/** The last level picks answer and when it was read. */
let keptPicks: { answer: LevelPicksAnswer; at: number } | null = null;

/** The level boards with rows. Each read ranks every class and weapon board
 *  from thousands of documents, so one answer is kept in process for the
 *  gate's keep; a failed read is not kept and answers no rows. */
export const readLevelPicks = Effect.fn("readLevelPicks")(
	function* () {
		const now = yield* Clock.currentTimeMillis;
		if (keptPicks && now - keptPicks.at < BOARD_GATE_KEEP_MS) {
			return keptPicks.answer;
		}
		const answer = yield* readLevelPicksNow();
		keptPicks = { answer, at: now };
		return answer;
	},
	orDefault(() => NO_LEVEL_PICKS)
);

/** Forgets the kept level picks answer (tests). */
export function forgetLevelPicks(): void {
	keptPicks = null;
}
