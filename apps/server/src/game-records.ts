// The server's half of the per-board gate (game-data board-kinds.ts): where
// each kind of board data lands when a game server reports it, and whether
// it holds at least one row as its boards count them. Most kinds read
// through rowsIn (rows-in.ts), like every picker answer, so they agree; the
// three whose boards rank or filter what they read ask those boards' own
// reads. A read that fails counts as no rows, and the board stays hidden.

import {
	BOARD_KIND_IDS,
	type BoardKindId,
	type BoardKinds,
	isLiveServer,
	modeRecordSources,
} from "@renown/game-data";
import { Effect } from "effect";

import { readActivityServers } from "./activity-store";
import { readLevelPicks } from "./board-picks-store";
import { RUN_SESSIONS } from "./run-stats";
import { type RowSource, rowsInAny } from "./rows-in";
import { STAT_TOTALS } from "./stat-totals-store";
import { TIMER_FEED, TIMER_PBS } from "./timer-store";

/** The kinds whose boards rank or filter what they read. */
type BoardReadKind = "levels" | "servers" | "weapons";
/** The kinds whose every stored row is a row of their boards. */
type StoredRowKind = Exclude<BoardKindId, BoardReadKind>;

/** Not the runs a cheat was used in (#485): no board ranks them. */
const COUNTS = { invalid: { $ne: true } };

/** Where each kind's rows are, as its boards read them. */
export function kindSources(kind: StoredRowKind): readonly RowSource[] {
	const sources: Record<StoredRowKind, readonly RowSource[]> = {
		// The rows the Gauntlet board folds (gauntlet-board-store.ts).
		gauntlet: [
			{
				collection: RUN_SESSIONS,
				filter: { ...COUNTS, depth: { $gt: 0 }, playlistId: "gauntlet" },
			},
		],
		leaderboards: [{ collection: "renown_leaderboard_entries", filter: {} }],
		// The rows some mode record board keeps (mode-records-store.ts).
		modes: modeRecordSources().map((filter) => ({
			collection: RUN_SESSIONS,
			filter: { ...filter, ...COUNTS },
		})),
		mvmStats: [{ collection: STAT_TOTALS, filter: {} }],
		runs: [{ collection: RUN_SESSIONS, filter: {} }],
		timer: [{ collection: TIMER_PBS, filter: {} }],
		timerFeed: [{ collection: TIMER_FEED, filter: {} }],
	};
	return sources[kind];
}

/** The kinds counted by their boards' own reads. Levels: a merc the level
 *  boards rank (XP above zero), and the All classes board ranks every merc
 *  any class board does. Weapons: a Weapon level or Quartermaster board
 *  with a merc on it, not a stored document that counts no weapon. Servers:
 *  the ones Right now lists as in a run (activity-store.ts), not one
 *  starting up or quiet. */
const boardReads = {
	levels: () => readLevelPicks().pipe(Effect.map((picks) => picks.classes)),
	servers: () =>
		readActivityServers.pipe(
			Effect.map((servers) => servers.some(isLiveServer))
		),
	weapons: () =>
		readLevelPicks().pipe(
			Effect.map(
				(picks) => picks.weapon.length > 0 || picks.quartermaster.length > 0
			)
		),
} satisfies Record<BoardReadKind, () => unknown>;

function isBoardReadKind(kind: BoardKindId): kind is BoardReadKind {
	return kind in boardReads;
}

/** True when the kind has at least one row as its boards count them. */
function kindHasRows(kind: BoardKindId) {
	return isBoardReadKind(kind)
		? boardReads[kind]()
		: rowsInAny(kindSources(kind));
}

/** One word per kind: true once a game server has reported a row for it. */
export const readBoardKinds = Effect.fn("readBoardKinds")(function* () {
	const found = yield* Effect.all(BOARD_KIND_IDS.map(kindHasRows), {
		concurrency: "unbounded",
	});
	const kinds: BoardKinds = Object.fromEntries(
		BOARD_KIND_IDS.map((kind, index) => [kind, found[index] === true])
	) as Record<BoardKindId, boolean>;
	return kinds;
});
