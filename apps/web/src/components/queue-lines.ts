// The mission queue in words: the wait, each stage's lines, the one line on
// the phone's order bar and what a screen reader hears when the stage
// changes. The words follow TF2's own matchmaking panel.

import type { PartyQueue } from "@renown/game-data";

/** "4:05" for a wait under an hour, "1:04:05" over it. */
export function formatWait(totalSeconds: number): string {
	const total = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
		: `${minutes}:${seconds}`;
}

function secondsBetween(fromIso: string, now: number): number {
	const from = Date.parse(fromIso);
	return Number.isNaN(from) ? 0 : Math.max(0, (now - from) / 1000);
}

/** The queue panel's lines, in TF2's matchmaking words. */
export interface QueueStageLines {
	/** The waited time beside the title while the queue searches, "1:24". */
	clock: string | null;
	/** The line under the title: the place in line, a start time, the mission. */
	detail: string;
	/** "Slots held for 0:45" once a match is ready; null before, or with no
	 *  end time from the API. */
	held: string | null;
	title: string;
}

/**
 * What the queue is doing, in words, after TF2's own matchmaking panel:
 * "Searching", then "Your match is ready" with Join Now. `now` is the clock;
 * `generatedAt` is when the API answered, so a server's start time counts
 * down between polls.
 */
export function queueStageLines(
	queue: PartyQueue,
	generatedAt: string,
	now: number,
	missionTitle: string | null
): QueueStageLines {
	switch (queue.stage) {
		case "searching":
			return {
				clock: searchClock(queue, now),
				detail: queue.position > 0 ? `Place ${queue.position} in line` : "",
				held: null,
				title: "Searching",
			};
		// The wait keeps counting while a server starts and while it loads the
		// mission: every member reads the one clock of the party (#106).
		case "starting": {
			const title = "Starting a server";
			const clock = searchClock(queue, now);
			if (queue.etaSeconds === null) {
				return { clock, detail: "", held: null, title };
			}
			const left = queue.etaSeconds - secondsBetween(generatedAt, now);
			return {
				clock,
				detail:
					left > 1 ? `Up in about ${formatWait(left)}` : "Up any second now",
				held: null,
				title,
			};
		}
		case "preparing":
			return {
				clock: searchClock(queue, now),
				detail: missionTitle ?? "",
				held: null,
				title: "Preparing your match",
			};
		default: {
			const held = heldClock(queue, now);
			return {
				clock: null,
				detail: missionTitle ?? "",
				held: held === null ? null : `${SLOTS_HELD} for ${held}`,
				title: "Your match is ready",
			};
		}
	}
}

/** The time the party has waited in the queue, "1:24". */
function searchClock(queue: PartyQueue, now: number): string {
	return formatWait(secondsBetween(queue.joinedAt, now));
}

/** What is left of the slots held once a match is found, "0:45"; null
 *  when the API sent no end time. */
function heldClock(queue: PartyQueue, now: number): string | null {
	const expires = queue.match ? Date.parse(queue.match.expiresAt) : Number.NaN;
	return Number.isNaN(expires) ? null : formatWait((expires - now) / 1000);
}

/** "Slots held" 0:45 on the bar beside Join, "for" added on the sheet. */
const SLOTS_HELD = "Slots held";

/** The queue in one short line, its clock apart (null for none). */
export interface QueueTicketLine {
	clock: string | null;
	/** What a screen reader hears: the stage, never the clock. */
	spoken: string;
	words: string;
}

/**
 * The queue in one line for the phone's order bar (lobby/order-dock.tsx):
 * how long the party has searched, then the stage, then the time its slots
 * are held. The clock comes apart from the words so its digits can keep
 * their places, and the spoken words leave it out, so a screen reader on
 * the bar does not hear it every second.
 */
export function queueTicketLine(
	queue: PartyQueue,
	now: number
): QueueTicketLine {
	switch (queue.stage) {
		case "searching":
			return {
				clock: searchClock(queue, now),
				spoken: "Searching",
				words: "Searching",
			};
		case "starting":
			return {
				clock: searchClock(queue, now),
				spoken: "Starting a server",
				words: "Starting a server",
			};
		case "preparing":
			return {
				clock: searchClock(queue, now),
				spoken: "Preparing",
				words: "Preparing",
			};
		default: {
			const held = heldClock(queue, now);
			return held === null
				? { clock: null, spoken: "Match ready", words: "Match ready" }
				: {
						clock: held,
						spoken: "Match ready, slots held",
						words: SLOTS_HELD,
					};
		}
	}
}

/**
 * One short sentence for screen readers when the stage changes. It leaves
 * out the clocks, so it is not read out again every second.
 */
export function queueAnnouncement(
	queue: PartyQueue,
	missionTitle: string | null
): string {
	switch (queue.stage) {
		case "searching":
			return queue.position > 0
				? `Searching. Place ${queue.position} in line.`
				: "Searching for a server.";
		case "starting":
			return "A server is starting for your party.";
		case "preparing":
			return missionTitle
				? `Preparing your match: ${missionTitle}. Your slots are held.`
				: "Preparing your match. Your slots are held.";
		default:
			return missionTitle
				? `Your match is ready: ${missionTitle}. Press Join Now.`
				: "Your match is ready. Press Join Now.";
	}
}
