// A merc leaves or goes AFK mid-run and the team drops to five. The game
// server keeps the seat for a short grace, then reports it open so the queue
// can fill it, and scales the run while it stays empty. The plugin
// (renown/shorthanded.inc) keeps the same numbers; the API uses the queue and
// leaver parts, and the portal the mid-run wording.
//
// This file stands on its own, so the portal and the API can each use it
// without the rest of the game data.

/** Seconds a merc who disconnects mid-run keeps their seat. */
export const RECONNECT_GRACE_SECONDS = 120;
/** Seconds an open seat waits for a backfill before the run scales. */
export const BACKFILL_WAIT_SECONDS = 60;
/** Each missing merc: robots lose this much health, credits and XP gain it. */
export const SHORT_HANDED_STEP_PERCENT = 10;
/** No more than this, however many mercs are missing. */
export const SHORT_HANDED_MAX_PERCENT = 30;
/** The XP bonus of a merc who fills an open seat mid-run, for that run. */
export const REINFORCEMENT_XP_PERCENT = 25;
/** Leaves counted for the queue cooldown look back this far. */
export const LEAVER_WINDOW_MS = 86_400_000;
/** This many leaves in the window bring a cooldown. */
export const LEAVER_LIMIT = 3;
/** How long the queue stays closed to a repeated leaver. */
export const LEAVER_COOLDOWN_MS = 600_000;

/** Why a RED seat opened mid-run: the merc left, or AFK moved them. */
export type SeatOpenReason = "left" | "afk";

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

/**
 * Until when a merc cannot queue, from the times they left runs (ms): the
 * third leave in 24 hours closes the queue for 10 minutes from that leave.
 * Null when the queue is open.
 */
export function leaverCooldownUntil(
	leftAt: readonly number[],
	now: number
): number | null {
	const recent = leftAt
		.filter((at) => at <= now && now - at < LEAVER_WINDOW_MS)
		.sort((a, b) => a - b);
	if (recent.length < LEAVER_LIMIT) {
		return null;
	}
	const until = (recent.at(-1) ?? now) + LEAVER_COOLDOWN_MS;
	return until > now ? until : null;
}

/** What a merc in a leaver cooldown is told when they try to queue. */
export function leaverCooldownLine(
	until: number,
	now: number,
	who: string | null = null
): string {
	const minutes = Math.max(1, Math.ceil((until - now) / 60_000));
	const subject = who ? `${who} left` : "You left";
	return `${subject} ${LEAVER_LIMIT} runs in 24 hours. The queue opens again in ${minutes} min.`;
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
