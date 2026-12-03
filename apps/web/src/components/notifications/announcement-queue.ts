// The order the announcement strips wait in under a screen's title, where one
// shows at a time: the most pressing kind first. No markup here, so all of it
// can be tested on its own.

import type { AnnouncementSeverity } from "@renown/game-data";

/** Most pressing first. A kind this list does not know waits at the back. */
export const SEVERITY_ORDER: readonly AnnouncementSeverity[] = [
	"maintenance",
	"warning",
	"event",
	"info",
];

function rank(severity: AnnouncementSeverity): number {
	const at = SEVERITY_ORDER.indexOf(severity);
	return at === -1 ? SEVERITY_ORDER.length : at;
}

/** The strips in the order they take the one place. Equal kinds keep theirs. */
export function announcementQueue<T extends { severity: AnnouncementSeverity }>(
	announcements: readonly T[]
): T[] {
	return announcements.toSorted((a, b) => rank(a.severity) - rank(b.severity));
}

/**
 * The place of the strip on show: the one the player stepped to, or the front
 * when they stepped to none or it has gone.
 */
export function queuePlace<Id>(
	queue: readonly { id: Id }[],
	shownId: Id | null
): number {
	const at = queue.findIndex((entry) => entry.id === shownId);
	return at === -1 ? 0 : at;
}

/**
 * What to hold after stepping on from place `at`. Null is the front: nothing
 * is held there, so a newer, more pressing notice can take it.
 */
export function nextInQueue<Id>(
	queue: readonly { id: Id }[],
	at: number
): Id | null {
	return queue[at + 1]?.id ?? null;
}

/**
 * What to hold after closing the strip at place `at`: the one after it.
 * Closing the front holds nothing, as the one after it is the new front.
 */
export function afterClosing<Id>(
	queue: readonly { id: Id }[],
	at: number
): Id | null {
	return at === 0 ? null : nextInQueue(queue, at);
}
