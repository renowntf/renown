import {
	isTimerCategory,
	isTimerTrack,
	RUN_ID_PATTERN,
	TIMER_INVALID_LABELS,
	TIMER_MAX_LOST_TRIES,
	TIMER_MAX_RUN_MS,
	TIMER_MAX_SQUAD,
	TIMER_MAX_WAVES,
	type TimerCategory,
	type TimerInvalidReason,
	type TimerTrack,
} from "@renown/game-data";
import { z } from "zod";

import type { AppContext } from "../http";
import { runAfkSchema } from "../run-afk-schema";

// What the timer routes take (timer.ts, timer-invalid.ts): the parts every
// request shares, and the run a game server sends.

export const steamIdSchema = z.string().regex(/^[0-9]{17}$/);
export const missionIdSchema = z.string().regex(/^[a-z0-9_-]{1,64}$/);
export const trackSchema = z.custom<TimerTrack>(isTimerTrack);
export const categorySchema = z.custom<TimerCategory>(isTimerCategory);
/** "all" or a season id. */
export const periodSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
/** The public id of a run: the game server's id and its own run id. */
export const runIdSchema = z.string().regex(RUN_ID_PATTERN);

/** Why a run does not count, as the game server saw it. */
const invalidSchema = z
	.object({
		reason: z.enum(
			Object.keys(TIMER_INVALID_LABELS) as [
				TimerInvalidReason,
				...TimerInvalidReason[],
			]
		),
		wave: z.number().int().min(0).max(TIMER_MAX_WAVES),
	})
	.strict();

export const submissionSchema = z
	.object({
		durationMs: z.number().int().positive().max(TIMER_MAX_RUN_MS),
		finishedAt: z.iso.datetime(),
		// Optional, an older plugin sends none: the five-star time of the
		// route, for the Elite XP (game-data elite-xp.ts).
		fiveStarSeconds: z
			.number()
			.int()
			.positive()
			.max(TIMER_MAX_RUN_MS / 1000)
			.optional(),
		// Optional, an older plugin sends none of the three: why the run does
		// not count, the lost tries, and the fewest mercs on RED of a
		// short-handed run (short-handed.ts).
		invalid: invalidSchema.optional(),
		lostTries: z.number().int().min(0).max(TIMER_MAX_LOST_TRIES).optional(),
		lowestTeamSize: z.number().int().min(1).max(TIMER_MAX_SQUAD).optional(),
		mapId: z.string().regex(/^[a-z0-9_]{1,64}$/),
		missionId: missionIdSchema,
		runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		splitsMs: z
			.array(z.number().int().nonnegative().max(TIMER_MAX_RUN_MS))
			.min(1)
			.max(TIMER_MAX_WAVES),
		squad: z
			.array(
				z
					.object({
						// Only sent when there is some, by a plugin that counts it.
						afk: runAfkSchema.optional(),
						className: z
							.string()
							.regex(/^[a-z_]{1,32}$/)
							.nullable(),
						displayName: z.string().max(64),
						fromStart: z.boolean(),
						steamId: steamIdSchema,
					})
					.strict()
			)
			.min(1)
			.max(TIMER_MAX_SQUAD),
		// Optional, an older plugin sends none: the most mercs on RED at once.
		squadSize: z.number().int().min(1).max(TIMER_MAX_SQUAD).optional(),
		startWave: z.number().int().min(1).max(TIMER_MAX_WAVES),
		track: trackSchema,
	})
	.strict();

/** Query parameters present on the request, for a strict schema. */
export function queryOf(c: AppContext, keys: readonly string[]) {
	const query: Record<string, string> = {};
	for (const key of keys) {
		const value = c.req.query(key);
		if (value !== undefined && value !== "") {
			query[key] = value;
		}
	}
	return query;
}
