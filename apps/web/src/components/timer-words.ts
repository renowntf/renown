// Timed missions in words, as the Records screens print them: periods, tiers,
// dates, places and squads.

import type { TimerSquadMember, TimerTier } from "@renown/game-data";
import { TIMER_ALL_TIME, TIMER_TIERS } from "@renown/game-data";

const SEASON_PERIOD = /^season-(\d+)$/;

/** "season-1" reads "Season 1"; "all" reads "All time". */
export function periodLabel(period: string): string {
	if (period === TIMER_ALL_TIME) {
		return "All time";
	}
	const match = period.match(SEASON_PERIOD);
	return match ? `Season ${match[1]}` : period;
}

export function tierById(tierId: string): TimerTier {
	return (
		TIMER_TIERS.find((tier) => tier.id === tierId) ??
		(TIMER_TIERS.at(-1) as TimerTier)
	);
}

/** Dark or light letters, whichever reads on the tier's colour. */
export function tierInk(color: string): string {
	const hex = color.replace("#", "");
	const [r, g, b] = [0, 2, 4].map(
		(start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255
	);
	const luminance = 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
	return luminance > 0.5 ? "#2a2725" : "#fff3e2";
}

/** "3 min ago", "5 h ago", "2 days ago", then the date. */
export function timeAgo(iso: string, now: number): string {
	const seconds = Math.max(0, (now - Date.parse(iso)) / 1000);
	if (seconds < 60) {
		return "Just now";
	}
	if (seconds < 3600) {
		return `${Math.floor(seconds / 60)} min ago`;
	}
	if (seconds < 86_400) {
		return `${Math.floor(seconds / 3600)} h ago`;
	}
	const days = Math.floor(seconds / 86_400);
	if (days < 14) {
		return days === 1 ? "Yesterday" : `${days} days ago`;
	}
	return formatRunDate(iso);
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
});

/** "12 Nov 2026". */
export function formatRunDate(iso: string): string {
	return dateFormatter.format(new Date(iso));
}

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(value: number): string {
	const tens = value % 100;
	if (tens >= 11 && tens <= 13) {
		return `${value}th`;
	}
	switch (value % 10) {
		case 1:
			return `${value}st`;
		case 2:
			return `${value}nd`;
		case 3:
			return `${value}rd`;
		default:
			return `${value}th`;
	}
}

/** Names of the mercs who played the whole run, then the late ones. */
export function squadNames(members: readonly TimerSquadMember[]): string {
	const names = members
		.filter((member) => member.fromStart)
		.map((member) => member.displayName);
	return names.length > 0 ? names.join(", ") : "Unknown squad";
}
