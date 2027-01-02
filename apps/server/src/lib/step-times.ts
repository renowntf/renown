import { Clock, Effect } from "effect";

// How long the steps of one request took, for its line in the request log
// (trace/trace-drain.ts): a slow report names the step that made it slow.
// Steps that run side by side each have their own time, so the steps can add
// up to more than the request took.

/** The milliseconds each named step took. */
export type StepTimes = Map<string, number>;

/** The steps a request's line names: more than these say nothing new. */
const STEPS_KEPT = 12;

/** Adds the time `self` takes to the step's, also when it fails. */
export function timed(times: StepTimes, step: string) {
	return <A, E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
		Effect.gen(function* () {
			const from = yield* Clock.currentTimeMillis;
			return yield* self.pipe(
				Effect.ensuring(
					Effect.gen(function* () {
						const took = (yield* Clock.currentTimeMillis) - from;
						times.set(step, (times.get(step) ?? 0) + took);
					})
				)
			);
		});
}

/** The slowest steps first, as "run 120": steps under a millisecond are left
 *  out. Lines, not keys: the log drops a key that looks like a secret's. */
export function slowestSteps(times: StepTimes): string[] {
	return [...times]
		.filter(([, took]) => took >= 1)
		.sort(([, a], [, b]) => b - a)
		.slice(0, STEPS_KEPT)
		.map(([step, took]) => `${step} ${Math.round(took)}`);
}
