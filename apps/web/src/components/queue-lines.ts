// The mission queue in words: the wait, each stage's lines, what a screen
// reader hears when the stage changes, and the row of stage lamps.

import type { PartyQueue, PartyQueueStage } from "@renown/game-data";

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

/**
 * What the queue is doing, in words. `now` is the clock; `generatedAt` is
 * when the API answered, so a server's start time counts down between polls.
 */
export function queueStageLines(
	queue: PartyQueue,
	generatedAt: string,
	now: number,
	missionTitle: string | null
): { detail: string; title: string } {
	switch (queue.stage) {
		case "searching":
			return {
				detail: queue.position > 0 ? `Place ${queue.position} in line` : "",
				title: `Searching ${formatWait(secondsBetween(queue.joinedAt, now))}`,
			};
		case "starting": {
			if (queue.etaSeconds === null) {
				return { detail: "", title: "Starting a server" };
			}
			const left = queue.etaSeconds - secondsBetween(generatedAt, now);
			return {
				detail:
					left > 1 ? `Up in about ${formatWait(left)}` : "Up any second now",
				title: "Starting a server",
			};
		}
		case "preparing":
			return {
				detail: missionTitle ?? "",
				title: "Preparing",
			};
		default: {
			const expires = queue.match
				? Date.parse(queue.match.expiresAt)
				: Number.NaN;
			return {
				detail: Number.isNaN(expires)
					? ""
					: `Slots held for ${formatWait((expires - now) / 1000)}`,
				title: missionTitle ? `Ready: ${missionTitle}` : "Ready",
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
				? `Preparing ${missionTitle}. Your slots are held.`
				: "Preparing the mission. Your slots are held.";
		default:
			return missionTitle
				? `Ready. ${missionTitle} is waiting. Press Join.`
				: "Ready. Press Join.";
	}
}

/** The four stages in order, for the row of lamps under the queue. */
export const QUEUE_STAGES: readonly { id: PartyQueueStage; label: string }[] = [
	{ id: "searching", label: "Search" },
	{ id: "starting", label: "Server" },
	{ id: "preparing", label: "Load" },
	{ id: "ready", label: "Join" },
];
