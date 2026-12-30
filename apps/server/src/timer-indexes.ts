import { Effect } from "effect";

import { Database } from "./services/database";
import { TIMED_RUNS, TIMER_FEED, TIMER_PBS } from "./timer-store";

// MongoDB reads the keys of an index in the order written, so these keep
// their order instead of the usual sorted keys.

// biome-ignore assist/source/useSortedKeys: index key order matters
const BOARD_INDEX = {
	missionId: 1,
	track: 1,
	category: 1,
	period: 1,
	timeMs: 1,
	finishedAt: 1,
} as const;
// biome-ignore assist/source/useSortedKeys: index key order matters
const PLAYER_INDEX = { steamId: 1, period: 1, finishedAt: -1 } as const;
/** The runs of one mission and track, and of one season: wave records. */
// biome-ignore assist/source/useSortedKeys: index key order matters
const WAVE_INDEX = { missionId: 1, track: 1, seasonId: 1 } as const;
/** The runs that wait to be judged, oldest first: timer-late-runs.ts. */
const LATE_INDEX = { receivedAt: 1 } as const;

/**
 * Indexes for the timer boards. The server creates them in the background
 * at start, like the other read indexes. A personal best's `_id` is already
 * unique per merc, board and period; the unique index below says so for
 * anyone reading the collection.
 */
export const ensureTimerIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			database.run((db) =>
				db.collection(TIMER_PBS).createIndex(
					{
						category: 1,
						missionId: 1,
						period: 1,
						steamId: 1,
						track: 1,
					},
					{ unique: true }
				)
			),
			database.run((db) => db.collection(TIMER_PBS).createIndex(BOARD_INDEX)),
			database.run((db) =>
				db.collection(TIMER_PBS).createIndex({ category: 1, period: 1 })
			),
			database.run((db) => db.collection(TIMER_PBS).createIndex(PLAYER_INDEX)),
			database.run((db) => db.collection(TIMER_PBS).createIndex({ runId: 1 })),
			database.run((db) => db.collection(TIMED_RUNS).createIndex(WAVE_INDEX)),
			database.run((db) =>
				db.collection(TIMED_RUNS).createIndex(LATE_INDEX, {
					partialFilterExpression: { outcomes: null },
				})
			),
			database.run((db) =>
				db.collection(TIMER_FEED).createIndex({ createdAt: -1 })
			),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} timer indexes`
		);
	}
});
