// Timed missions in words, as the Records screens print them: periods, tiers,
// dates, places and squads.

import type {
	SeasonConfig,
	TimerRunDetail,
	TimerTier,
} from "@renown/game-data";
import {
	seasonKeyLabel,
	TIMER_ALL_TIME,
	TIMER_TIERS,
} from "@renown/game-data";

import { zoneDay } from "@/lib/time-zone/format";

const ALL_TIME = "All time";
const EARLIER_SEASON = "Earlier season";

/**
 * A records period in words: "all" reads "All time", a season key reads as
 * seasonKeyLabel names it from the season config (The Foundry, the running
 * season's label), and any other season "Earlier season", never a number
 * built from its key.
 */
export function periodLabel(
	period: string,
	season: Pick<SeasonConfig, "id" | "label">
): string {
	if (period === TIMER_ALL_TIME) {
		return ALL_TIME;
	}
	return seasonKeyLabel(period, season) ?? EARLIER_SEASON;
}

/** periodLabel inside a line: "all time", "an earlier season", a name as it is. */
export function periodInLine(
	period: string,
	season: Pick<SeasonConfig, "id" | "label">
): string {
	const label = periodLabel(period, season);
	if (label === ALL_TIME) {
		return "all time";
	}
	return label === EARLIER_SEASON ? "an earlier season" : label;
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
export function timeAgo(iso: string, now: number, zone: string): string {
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
	return formatRunDate(iso, zone);
}

/** "12 Nov 2026". */
export function formatRunDate(iso: string, zone: string): string {
	return zoneDay(iso, zone);
}

/** "Elite XP: 240 each, 120 s faster than five stars", or null for none. */
export function eliteXpWords(
	run: Pick<TimerRunDetail, "eliteXp" | "invalid">
): string | null {
	return run.eliteXp && !run.invalid
		? `Elite XP: ${run.eliteXp.xp} each, ${run.eliteXp.secondsSaved} s faster than five stars`
		: null;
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
