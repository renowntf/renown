// When a playlist window starts and ends: a short slot, a day from the daily
// reset hour, or a week from Tuesday at the daily reset hour. The week is the
// one rotation week every part counts (lib/rotation-calendar.ts).

import { DEFAULT_OPERATION_CONFIG, type OperationConfig } from "./admin-config";
import { DAY_MS, HOUR_MS } from "./lib/calendar";
import { weekStartMs } from "./lib/rotation-calendar";
import type { PlaylistDefinition } from "./playlist-types";

/** Start and end of the playlist window that contains `date`. */
export function playlistWindowBounds(
	playlist: PlaylistDefinition,
	date: Date,
	operation: OperationConfig = DEFAULT_OPERATION_CONFIG
): { endsAt: Date; startsAt: Date } {
	const now = date.getTime();
	if (playlist.cadence === "slot") {
		const slotMs = Math.max(1, playlist.slotHours) * HOUR_MS;
		const start = Math.floor(now / slotMs) * slotMs;
		return { endsAt: new Date(start + slotMs), startsAt: new Date(start) };
	}
	const resetMs =
		Math.min(23, Math.max(0, operation.dailyResetHourUtc)) * HOUR_MS;
	if (playlist.cadence === "daily") {
		const start = Math.floor((now - resetMs) / DAY_MS) * DAY_MS + resetMs;
		return { endsAt: new Date(start + DAY_MS), startsAt: new Date(start) };
	}
	const start = weekStartMs(new Date(now - resetMs)) + resetMs;
	return { endsAt: new Date(start + 7 * DAY_MS), startsAt: new Date(start) };
}
