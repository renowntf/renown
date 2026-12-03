// When a playlist window starts and ends: a short slot, a day from the daily
// reset hour, or a week from the weekly reset day.

import { DEFAULT_OPERATION_CONFIG, type OperationConfig } from "./admin-config";
import { DAY_MS, HOUR_MS } from "./lib/calendar";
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
	const resetHour = Math.min(23, Math.max(0, operation.dailyResetHourUtc));
	let start = Date.UTC(
		date.getUTCFullYear(),
		date.getUTCMonth(),
		date.getUTCDate(),
		resetHour
	);
	if (start > now) {
		start -= DAY_MS;
	}
	if (playlist.cadence === "daily") {
		return { endsAt: new Date(start + DAY_MS), startsAt: new Date(start) };
	}
	const resetDay = ((Math.trunc(operation.weeklyResetDayUtc) % 7) + 7) % 7;
	const daysSinceReset = (new Date(start).getUTCDay() - resetDay + 7) % 7;
	start -= daysSinceReset * DAY_MS;
	return { endsAt: new Date(start + 7 * DAY_MS), startsAt: new Date(start) };
}
