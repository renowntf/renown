// Elite XP (renowntf/renown#204): a timed run that is faster than the
// five-star time pays XP for every second saved, up to a limit for the run.
// Five stars are at par (wave-pars.ts), so this starts where stars stop.
//
// The API pays it (apps/server/src/elite-xp.ts), to every merc in from the
// start, and only for a run that counts for records. The game server sends
// the five-star time it played against, from the squad of each wave. The API
// works the time out from the mission's own waves too and takes the shorter
// of the two, so neither number alone can raise the XP. A mission whose waves
// the API does not know (a Workshop map) pays no Elite XP.

import { wavePar, wavePlans } from "./wave-pars";

/** The most Elite XP a run can pay: game servers take a grant up to this. */
export const ELITE_XP_MAX = 1000;

/** The built-in rates; an admin sets them on the Tunables page. */
export const ELITE_XP = { limit: 500, perSecond: 2 } as const;

export interface EliteXpRates {
	/** The most XP one run pays each merc. */
	limit: number;
	/** XP for each second under the five-star time. */
	perSecond: number;
}

/** What a run paid each of its mercs. */
export interface EliteXpAward {
	fiveStarSeconds: number;
	/** Whole seconds under the five-star time. */
	secondsSaved: number;
	xp: number;
}

export interface EliteXpRun {
	durationMs: number;
	/** The game server's five-star time. An older plugin sends none. */
	fiveStarSeconds?: number;
	invalid?: unknown;
	missionId: string;
	splitsMs: readonly number[];
	squad: readonly unknown[];
	startWave: number;
}

/** The five-star time of a run's waves, or null when a wave is not known. */
export function routeFiveStarSeconds(
	run: Pick<EliteXpRun, "missionId" | "splitsMs" | "squad" | "startWave">
): number | null {
	const first = run.startWave - 1;
	const waves = run.splitsMs.length;
	const plans = wavePlans(run.missionId)?.slice(first, first + waves);
	if (!plans || waves < 1 || plans.length !== waves) {
		return null;
	}
	return plans.reduce(
		(total, plan, index) =>
			total + wavePar(plan, run.startWave + index, run.squad.length),
		0
	);
}

/** The XP for a time against a five-star time, or null for none. */
export function eliteXpForTime(
	durationMs: number,
	fiveStarSeconds: number,
	rates: EliteXpRates
): EliteXpAward | null {
	const secondsSaved = Math.floor((fiveStarSeconds * 1000 - durationMs) / 1000);
	if (!(durationMs > 0 && secondsSaved > 0)) {
		return null;
	}
	const xp = Math.min(
		ELITE_XP_MAX,
		rates.limit,
		Math.floor(secondsSaved * rates.perSecond)
	);
	return xp > 0 ? { fiveStarSeconds, secondsSaved, xp } : null;
}

/** What a submitted run pays each merc in from the start, or null. */
export function eliteXpForRun(
	run: EliteXpRun,
	rates: EliteXpRates
): EliteXpAward | null {
	const own = routeFiveStarSeconds(run);
	if (run.invalid || own === null || run.fiveStarSeconds === undefined) {
		return null;
	}
	return eliteXpForTime(
		run.durationMs,
		Math.min(own, run.fiveStarSeconds),
		rates
	);
}
