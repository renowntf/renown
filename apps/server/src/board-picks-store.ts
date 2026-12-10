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
	type TimerTrack,
	weaponById,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import { readClassMercs, readWeaponMercs } from "./level-boards-store";
import { orDefault } from "./lib/or-default";
import { rowsIn } from "./rows-in";
import { Database } from "./services/database";
import { readRenownConfig } from "./store";
import { TIMER_PBS } from "./timer-store";

/** The mercs among `steamIds` with a timed run on record: the mercs whose
 *  /records/player page is open. The page is built on the merc's timed runs
 *  (GET /api/renown/timer/players/:steamId answers 404 without one), and no
 *  page shows MvM stat sheets, so stats alone open nothing. */
export const readMercPages = Effect.fn("readMercPages")(
	function* (steamIds: readonly string[]) {
		if (steamIds.length === 0) {
			return [];
		}
		const database = yield* Database;
		const timed = yield* database.run((db) =>
			db
				.collection(TIMER_PBS)
				.distinct("steamId", { steamId: { $in: [...steamIds] } })
		);
		const found = new Set(timed);
		return steamIds.filter((id) => found.has(id));
	},
	orDefault((): string[] => [])
);

/** The squad sizes and periods of one mission track that hold a time. */
export const readBoardPicks = Effect.fn("readBoardPicks")(function* (
	missionId: string,
	track: TimerTrack,
	seasonId: string
) {
	const boards = [TIMER_ALL_TIME, seasonId].flatMap((period) =>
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
