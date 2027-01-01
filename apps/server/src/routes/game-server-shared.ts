import type { RenownAdminConfig, TunableValues } from "@renown/game-data";
import type { Effect } from "effect";

import type { StoredServerProgress } from "../domain";
import { softly } from "../lib/or-default";
import { type StepTimes, timed } from "../lib/step-times";
import type { RenownSyncPayload } from "../renown-sync-schema";

// What the game server routes (game-server*.ts) share: their answer headers,
// the clock check every report passes and the sync context. The fallback that
// keeps one news item from costing the merc the rest of a sync is `softly`
// (lib/or-default.ts).

export const NO_STORE = { "Cache-Control": "no-store" } as const;

/** A report is accepted only when its clock is this close to the API's. */
export const CLOCK_SKEW_MS = 300_000;

/** One accepted sync and what every part of keeping it reads. */
export interface SyncContext {
	readonly config: RenownAdminConfig;
	/** The steps that failed: the answer asks for the merc's next sync early. */
	readonly missed: string[];
	/** When the API took the sync, in epoch milliseconds. */
	readonly now: number;
	/** The stats this server reported before this sync, or null for its first. */
	readonly previousStats: Record<string, unknown> | null;
	/** The season this sync's season XP and season contracts count in. */
	readonly seasonNumber: number;
	readonly sync: RenownSyncPayload;
	/** How long each step took, for the request log. */
	readonly times: StepTimes;
	/** The merc's progress with this sync in it and all their XP added up
	 * (progress-reads.ts). */
	readonly total: StoredServerProgress | undefined;
	/** Admin's tunables: every payout reads them. */
	readonly values: TunableValues;
}

/** `softly` for a step of a sync that the next sync does again: a failure is
 *  noted in the context's `missed`, and its time in `times`. */
export function syncStep(context: Pick<SyncContext, "missed" | "times">) {
	return <B>(step: string, message: string, fallback: () => B) => {
		const soft = softly(message, () => {
			context.missed.push(step);
			return fallback();
		});
		return <A, E, R>(
			self: Effect.Effect<A, E, R>
		): Effect.Effect<A | B, never, R> =>
			self.pipe(soft, timed(context.times, step));
	};
}
