import { Effect } from "effect";
import type { Db } from "mongodb";

import { oweEliteXp } from "./elite-xp";
import { Database } from "./services/database";
import { type StoredTimedRun, TIMED_RUNS } from "./timer-store";
import { finishJudging } from "./timer-submit";

// Judges the runs that were saved and then never judged, because the server
// or the database stopped half way. Such a run has no outcomes, so its mercs
// may have no time on the boards. It runs every minute. Two servers may do it
// at once: judging a run twice writes the same.

const ROUND_EVERY = "1 minute";
/** Most runs one round judges; the next round goes on. */
const ROUND_MAX = 50;
/** A younger run may still be in its own first try. */
const WAIT_MS = 5 * 60_000;

/** One round, the oldest run first. Answers how many it could not judge. */
export async function judgeLateRuns(db: Db, now: Date): Promise<number> {
	const runs = db.collection<StoredTimedRun>(TIMED_RUNS);
	const late = await runs
		.find({
			invalid: null,
			outcomes: null,
			receivedAt: { $lte: new Date(now.getTime() - WAIT_MS) },
		})
		.sort({ receivedAt: 1 })
		.limit(ROUND_MAX)
		.toArray();
	let failed = 0;
	for (const { _id } of late) {
		try {
			// Read again: it may be judged or marked since the round began.
			const run = await runs.findOne({ _id, invalid: null, outcomes: null });
			if (run) {
				await oweEliteXp(db, run, now);
				await finishJudging(db, run);
			}
		} catch {
			// The next round tries this one again; the rest go on.
			failed += 1;
		}
	}
	return failed;
}

/** The rounds that judge late runs, forked at start. */
export const lateRunRounds = Effect.forever(
	Database.use((database) =>
		database.run((db) => judgeLateRuns(db, new Date()))
	).pipe(
		Effect.tap((failed) =>
			failed > 0
				? Effect.logWarning(`${failed} timed runs could not be judged`)
				: Effect.void
		),
		Effect.catchCause((cause) =>
			Effect.logWarning("The timed runs round failed", cause)
		),
		Effect.andThen(Effect.sleep(ROUND_EVERY))
	)
);
