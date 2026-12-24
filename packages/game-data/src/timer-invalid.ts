import type { TimerSquadMember } from "./timer-api";

// Runs that do not count: something on the server changed the fight, or a
// staff member said so. The run is saved with its time, splits and squad, but
// it never goes on a board, never is a personal best and pays no star XP.
// The game server plugin (renown/timer_invalid.inc) and titan.tf use the same
// reason ids.

/** The reason ids and the words mercs read. */
export const TIMER_INVALID_LABELS = {
	cash: "Cash set by command",
	cheats: "Cheats were on",
	command: "Admin command",
	god: "God mode",
	noclip: "Noclip",
	respawn: "Respawn by command",
	skipped: "Waves skipped",
	spawned: "Spawned by command",
	speed: "Game speed changed",
	staff: "Marked by staff",
	teleport: "Teleport",
} as const;

export type TimerInvalidReason = keyof typeof TIMER_INVALID_LABELS;

/** Why a run does not count: the first thing that happened, and when. */
export interface TimerInvalid {
	reason: TimerInvalidReason;
	/** The wave it happened in; 0 before the first wave, or by staff. */
	wave: number;
}

/** The longest note staff write when they mark a run. */
export const TIMER_MARK_REASON_MAX = 200;

export function isTimerInvalidReason(
	value: unknown
): value is TimerInvalidReason {
	return (
		typeof value === "string" && Object.hasOwn(TIMER_INVALID_LABELS, value)
	);
}

/** The mark of a run as it came over the wire, or null for a run that counts. */
export function parseTimerInvalid(value: unknown): TimerInvalid | null {
	const mark = value as { reason?: unknown; wave?: unknown } | null | undefined;
	if (!(mark && isTimerInvalidReason(mark.reason))) {
		return null;
	}
	const wave = Number.isInteger(mark.wave) ? Number(mark.wave) : 0;
	return { reason: mark.reason, wave: Math.max(0, wave) };
}

/** "Cash set by command, wave 3", or "God mode, before the first wave". */
export function timerInvalidWords(invalid: TimerInvalid): string {
	const label = TIMER_INVALID_LABELS[invalid.reason];
	if (invalid.reason === "staff") {
		return label;
	}
	return invalid.wave > 0
		? `${label}, wave ${invalid.wave}`
		: `${label}, before the first wave`;
}

/** One saved run that does not count, as the boards list it: no place. */
export interface TimerInvalidRun {
	finishedAt: string;
	invalid: TimerInvalid;
	lostTries: number;
	runId: string;
	squad: readonly TimerSquadMember[];
	timeMs: number;
}

/** The runs of one board that do not count, the newest first. */
export interface TimerInvalidRuns {
	rows: readonly TimerInvalidRun[];
	total: number;
}
