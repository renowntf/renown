// The lobby's surge line: the Double XP Rush or Overcharge Storm on every
// server right now, else the next one (GET /api/renown/surges, game-data
// surges.ts). Pure, so the words are tested (surge-lines.test.ts).

import {
	SURGE_EFFECTS,
	SURGE_LABELS,
	type Surge,
	type SurgesAnswer,
} from "@renown/game-data";

export interface SurgeLine {
	kind: Surge["kind"];
	/** "on" while the event runs, "next" before it starts. */
	state: "on" | "next";
	tag: string;
	text: string;
	title: string;
}

const STORM_TIMES = SURGE_EFFECTS.overcharge.chargeRateTimes;
const STORM_XP = 1 + SURGE_EFFECTS.overcharge.killXpBonusPercent / 100;
const RUSH_XP = 1 + SURGE_EFFECTS.double_xp.xpBonusPercent / 100;

/** m:ss under an hour, else "1 h 05 min". */
export function surgeClock(ms: number): string {
	const seconds = Math.max(0, Math.ceil(ms / 1000));
	if (seconds >= 3600) {
		const hours = Math.floor(seconds / 3600);
		const minutes = Math.floor((seconds % 3600) / 60);
		return `${hours} h ${String(minutes).padStart(2, "0")} min`;
	}
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function minutesLong(surge: Surge): number {
	return Math.round(
		(Date.parse(surge.endsAt) - Date.parse(surge.startsAt)) / 60_000
	);
}

function what(surge: Surge): string {
	return surge.kind === "overcharge"
		? `In Expeditions, ${STORM_TIMES}x the charged robots, each worth ${STORM_XP}x XP.`
		: `${RUSH_XP}x XP from credits in every mode.`;
}

/**
 * The line at `now` (the API's clock): the event on, else the next one
 * within the answer's 24 hours, else null. An event already over by `now`
 * (the answer is a little old) is skipped.
 */
export function surgeLine(
	answer: SurgesAnswer | null,
	now: number
): SurgeLine | null {
	if (!answer) {
		return null;
	}
	const events = [answer.active, ...answer.upcoming].filter(
		(surge): surge is Surge => surge !== null && Date.parse(surge.endsAt) > now
	);
	const on = events.find((surge) => Date.parse(surge.startsAt) <= now);
	if (on) {
		return {
			kind: on.kind,
			state: "on",
			tag: on.kind === "overcharge" ? "Storm on" : `${RUSH_XP}x XP on`,
			text: `${what(on)} On every Renown server, ${surgeClock(Date.parse(on.endsAt) - now)} left.`,
			title: SURGE_LABELS[on.kind],
		};
	}
	const [next] = events
		.filter((surge) => Date.parse(surge.startsAt) > now)
		.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
	if (!next) {
		return null;
	}
	return {
		kind: next.kind,
		state: "next",
		tag: `In ${surgeClock(Date.parse(next.startsAt) - now)}`,
		text: `Next on every Renown server, for ${minutesLong(next)} min. ${what(next)}`,
		title: SURGE_LABELS[next.kind],
	};
}
