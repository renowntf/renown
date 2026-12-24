import { RUN_AFK_MAX_WAVES } from "@renown/game-data";
import { z } from "zod";

// A merc's AFK time in a run as a game server sends it (run-afk.ts), the same
// in a timed run and in a sync's run report. Sent only when there is some.

/** A day: longer than any run. */
const seconds = z.number().int().positive().max(86_400);

function within(part: { of: number; seconds: number }): boolean {
	return part.seconds <= part.of;
}

const TOO_LONG = "AFK time is longer than the fight";

const afkWaveSchema = z
	.object({
		counts: z.boolean(),
		of: seconds,
		seconds,
		wave: z.number().int().min(1).max(10_000),
	})
	.strict()
	.refine(within, TOO_LONG);

export const runAfkSchema = z
	.object({
		counts: z.boolean(),
		of: seconds,
		seconds,
		waves: z.array(afkWaveSchema).max(RUN_AFK_MAX_WAVES),
	})
	.strict()
	.refine(within, TOO_LONG);
