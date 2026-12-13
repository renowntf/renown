// When a playlist window starts and ends: a short slot, a day, or a week
// from Tuesday. Days and weeks turn over at ROTATION_RESET_HOUR_UTC, 5 pm in
// Singapore, on the one rotation week every part counts
// (lib/rotation-calendar.ts).

import { DAY_MS, HOUR_MS } from "./lib/calendar";
import { ROTATION_RESET_HOUR_UTC, weekStartMs } from "./lib/rotation-calendar";
import type { PlaylistDefinition } from "./playlist-types";

const RESET_MS = ROTATION_RESET_HOUR_UTC * HOUR_MS;

/** Start and end of the playlist window that contains `date`. */
export function playlistWindowBounds(
	playlist: PlaylistDefinition,
	date: Date
): { endsAt: Date; startsAt: Date } {
	const now = date.getTime();
	if (playlist.cadence === "slot") {
		const slotMs = Math.max(1, playlist.slotHours) * HOUR_MS;
		const start = Math.floor(now / slotMs) * slotMs;
		return { endsAt: new Date(start + slotMs), startsAt: new Date(start) };
	}
	if (playlist.cadence === "daily") {
		const start = Math.floor((now - RESET_MS) / DAY_MS) * DAY_MS + RESET_MS;
		return { endsAt: new Date(start + DAY_MS), startsAt: new Date(start) };
	}
	const start = weekStartMs(new Date(now - RESET_MS)) + RESET_MS;
	return { endsAt: new Date(start + 7 * DAY_MS), startsAt: new Date(start) };
}

/**
 * The date a window picks its maps with. A daily window takes the UTC day it
 * ends on, so the day from 5 pm SGT yesterday to 5 pm SGT today is today's,
 * and moving the reset off midnight never brings back a day already played.
 * Weekly windows and slots pick with their start.
 */
export function playlistPickDate(
	playlist: PlaylistDefinition,
	bounds: { endsAt: Date; startsAt: Date }
): Date {
	return playlist.cadence === "daily"
		? new Date(bounds.endsAt.getTime() - 1)
		: bounds.startsAt;
}
