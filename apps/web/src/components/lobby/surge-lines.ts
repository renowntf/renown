// The lobby's surge ticket: the Double XP Rush or Overcharge Storm on every
// server right now, else the next one (GET /api/renown/surges, game-data
// surges.ts). Pure, so the words are tested (surge-lines.test.ts). The
// ticket itself is surge-ticket.tsx.

import {
	SURGE_EFFECTS,
	SURGE_LABELS,
	type Surge,
	type SurgesAnswer,
} from "@renown/game-data";

export interface SurgeSlip {
	/** The clock: time left while on, time to the start before. */
	clock: string;
	/** The short mark on a phone's bar: "2x XP" or "Storm". */
	flag: string;
	/** What the event pays, in one line. */
	gives: string;
	kind: Surge["kind"];
	/** The share of the event still to run, 1 to 0; 1 before it starts. */
	left: number;
	/** How long the event runs, in minutes. */
	minutes: number;
	/** True when the clock is under an hour: a phone's bar shows only those. */
	soon: boolean;
	/** The whole ticket in one sentence, for a screen reader. */
	spoken: string;
	/** "on" while the event runs, "next" before it starts. */
	state: "on" | "next";
	title: string;
	/** Where it counts: "Every mode" or "Expeditions only" (a Storm). */
	where: string;
}

const STORM_TIMES = SURGE_EFFECTS.overcharge.chargeRateTimes;
const STORM_XP = 1 + SURGE_EFFECTS.overcharge.killXpBonusPercent / 100;
const RUSH_XP = 1 + SURGE_EFFECTS.double_xp.xpBonusPercent / 100;
const HOUR_MS = 3_600_000;

/** The Rush's mark, big on its ticket: "2x". */
export const RUSH_MARK = `${RUSH_XP}x`;

/** m:ss under an hour, else "1h 05m" (as the sheet's own "1d 20h"). */
export function surgeClock(ms: number): string {
	const seconds = Math.max(0, Math.ceil(ms / 1000));
	if (seconds >= 3600) {
		const hours = Math.floor(seconds / 3600);
		const minutes = Math.floor((seconds % 3600) / 60);
		return `${hours}h ${String(minutes).padStart(2, "0")}m`;
	}
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The clock said aloud: "1 h 05 min" for "1h 05m", m:ss as it is. */
function saidClock(clock: string): string {
	return clock.endsWith("m")
		? `${clock.slice(0, -1).replace("h ", " h ")} min`
		: clock;
}

function minutesLong(surge: Surge): number {
	return Math.round(
		(Date.parse(surge.endsAt) - Date.parse(surge.startsAt)) / 60_000
	);
}

function words(surge: Surge) {
	return surge.kind === "overcharge"
		? {
				flag: "Storm",
				gives: `${STORM_TIMES}x charged robots, ${STORM_XP}x XP each`,
				spokenWhere: "in Expeditions",
				where: "Expeditions only",
			}
		: {
				flag: `${RUSH_MARK} XP`,
				gives: `${RUSH_MARK} XP from credits`,
				spokenWhere: "in every mode",
				where: "Every mode",
			};
}

/**
 * The ticket at `now` (the API's clock): the event on, else the next one
 * within the answer's 24 hours, else null. An event already over by `now`
 * (the answer is a little old) is skipped.
 */
export function surgeSlip(
	answer: SurgesAnswer | null,
	now: number
): SurgeSlip | null {
	if (!answer) {
		return null;
	}
	const events = [answer.active, ...answer.upcoming].filter(
		(surge): surge is Surge => surge !== null && Date.parse(surge.endsAt) > now
	);
	const on = events.find((surge) => Date.parse(surge.startsAt) <= now);
	if (on) {
		const { flag, gives, spokenWhere, where } = words(on);
		const starts = Date.parse(on.startsAt);
		const ends = Date.parse(on.endsAt);
		const clock = surgeClock(ends - now);
		const title = SURGE_LABELS[on.kind];
		return {
			clock,
			flag,
			gives,
			kind: on.kind,
			left: Math.min(1, Math.max(0, (ends - now) / (ends - starts))),
			minutes: minutesLong(on),
			soon: true,
			spoken: `${title} is on, on every Renown server: ${gives}, ${spokenWhere}. ${clock} left.`,
			state: "on",
			title,
			where,
		};
	}
	const [next] = events
		.filter((surge) => Date.parse(surge.startsAt) > now)
		.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
	if (!next) {
		return null;
	}
	const { flag, gives, spokenWhere, where } = words(next);
	const wait = Date.parse(next.startsAt) - now;
	const clock = surgeClock(wait);
	const minutes = minutesLong(next);
	const title = SURGE_LABELS[next.kind];
	return {
		clock,
		flag,
		gives,
		kind: next.kind,
		left: 1,
		minutes,
		soon: wait < HOUR_MS,
		spoken: `Next event on every Renown server: ${title}, in ${saidClock(clock)}, for ${minutes} min. ${gives}, ${spokenWhere}.`,
		state: "next",
		title,
		where,
	};
}

/**
 * A Storm counts in Expeditions only: the way there from another playlist's
 * sheet. Null on the Expeditions sheet itself, while a queue or a match
 * holds the sheet, and when Expeditions are not running.
 */
export function wayToExpeditions(
	playlistIds: readonly string[],
	selectedId: string,
	held: boolean,
	open: (id: "expeditions") => void
): (() => void) | null {
	if (held || selectedId === "expeditions") {
		return null;
	}
	return playlistIds.includes("expeditions") ? () => open("expeditions") : null;
}
