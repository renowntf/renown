// A merc leaves or goes AFK mid-run and the team drops to five. The game
// server keeps the seat for a short grace, then reports it open so the queue
// can fill it, and scales the run while it stays empty. The plugin
// (renown/shorthanded.inc) keeps the same numbers; the API uses the queue
// parts, and the portal the mid-run wording. What a leave costs the merc is
// in conduct.ts.
//
// This file stands on its own, so the portal and the API can each use it
// without the rest of the game data.

/**
 * Seconds a merc who disconnects mid-run keeps their seat: enough to restart
 * TF2 after a crash and load the map. Dota 2 gives 5 minutes, Overwatch 1 to
 * 2; a co-op team waits on the seat, so Renown sits between.
 */
export const RECONNECT_GRACE_SECONDS = 180;
/** Seconds an open seat waits for a backfill before the run scales. */
export const BACKFILL_WAIT_SECONDS = 60;
/** Each missing merc: robots lose this much health, credits and XP gain it. */
export const SHORT_HANDED_STEP_PERCENT = 10;
/** No more than this, however many mercs are missing. */
export const SHORT_HANDED_MAX_PERCENT = 30;
/** The XP bonus of a merc who fills an open seat mid-run, for that run. */
export const REINFORCEMENT_XP_PERCENT = 25;

/**
 * Why a RED seat opened mid-run: the merc left, AFK moved them, or their game
 * lost the server (TF2 timed them out: a crash or a dropped connection).
 */
export type SeatOpenReason = "left" | "afk" | "crash";

/**
 * How many mercs the team is short. The team is the most mercs it had on RED
 * this run, never more than the mode's team size (6, or 7 to 10 with Big
 * Squad). A team that started small is not short.
 */
export function missingMercs(
	teamSize: number,
	peakTeam: number,
	onRed: number
): number {
	const team = Math.min(Math.trunc(teamSize), Math.trunc(peakTeam));
	return Math.max(0, team - Math.max(0, Math.trunc(onRed)));
}

/** The percent for this many missing mercs: 10 each, 30 at most. */
export function shortHandedPercent(missing: number): number {
	return Math.min(
		SHORT_HANDED_MAX_PERCENT,
		Math.max(0, Math.trunc(missing)) * SHORT_HANDED_STEP_PERCENT
	);
}

export interface ShortHandedScaling {
	/** Extra credits for the team, in percent of each pickup. */
	creditsBonusPercent: number;
	missing: number;
	/** Robot health change in percent: 0, -10, -20 or -30. */
	robotHealthPercent: number;
	/** The "Short-handed" XP bonus of every merc, in percent of credit XP. */
	xpBonusPercent: number;
}

/** The scaling of a wave played this many mercs short. */
export function shortHandedScaling(missing: number): ShortHandedScaling {
	const percent = shortHandedPercent(missing);
	return {
		creditsBonusPercent: percent,
		missing: Math.max(0, Math.trunc(missing)),
		robotHealthPercent: percent === 0 ? 0 : -percent,
		xpBonusPercent: percent,
	};
}

/** A bonus in percent of some credit XP, rounded down. */
export function bonusXp(credits: number, percent: number): number {
	if (credits <= 0 || percent <= 0) {
		return 0;
	}
	return Math.floor((credits * percent) / 100);
}

/** A run in progress, as a seat in it is offered. */
export interface MidRunSeat {
	/** The wave in play or next, from 1. */
	wave: number;
	/** The run's waves; 0 for an endless run. */
	waves: number;
}

/** The small line of a seat in a run in progress. */
export function midRunLine(seat: MidRunSeat): string {
	const wave = Math.max(1, Math.trunc(seat.wave));
	const of = seat.waves > 0 ? ` of ${Math.trunc(seat.waves)}` : "";
	return `Joining wave ${wave}${of}, Reinforcement +${REINFORCEMENT_XP_PERCENT}% XP`;
}
