import type { SeasonConfig } from "./season-config";
import { DAY_MS, EVENT_MONTH_NAMES, MONTH_NAMES } from "./lib/calendar";

/**
 * How seasons change.
 * - manual: the admin sets the season, its dates and its end by hand.
 * - automated: the saved season is the first of a chain. A new season starts
 *   every calendar month on the same day of the month as the saved start
 *   date, numbered on from the saved season, and each one ends the day
 *   before the next one starts. A saved season with its own end date runs to
 *   it, and the monthly chain starts the day after. Dates are UTC.
 */
export type SeasonMode = "automated" | "manual";

export const SEASON_MODES: readonly SeasonMode[] = ["manual", "automated"];

function parseIsoDate(
	value: string
): { day: number; month: number; year: number } | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) {
		return null;
	}
	const year = Number(match[1]);
	const month = Number(match[2]) - 1;
	const day = Number(match[3]);
	if (month < 0 || month > 11 || day < 1 || day > 31) {
		return null;
	}
	return { day, month, year };
}

function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/**
 * The anchor date moved on by whole months. A day that does not exist in the
 * target month (the 31st in April) becomes that month's last day, so every
 * season stays one calendar month long.
 */
function addMonths(
	year: number,
	month: number,
	day: number,
	months: number
): Date {
	const total = year * 12 + month + months;
	const targetYear = Math.floor(total / 12);
	const targetMonth = total - targetYear * 12;
	const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
	return new Date(Date.UTC(targetYear, targetMonth, targetDay));
}

function isoDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

/** Season label for a season the schedule started, such as "Season 4 · Smissmas 2026". */
export function automatedSeasonLabel(
	number: number,
	start: Date,
	/** Admin's names by month (tunables.ts seasons.monthNames). */
	monthNames?: readonly string[]
): string {
	const month = start.getUTCMonth();
	const name =
		monthNames?.[month] ?? EVENT_MONTH_NAMES[month] ?? MONTH_NAMES[month];
	return `Season ${number} · ${name} ${start.getUTCFullYear()}`;
}

/**
 * Admin's automated schedule (tunables.ts seasonScheduleWith). Without it a
 * season is one calendar month from the saved start date's day.
 * - lengthMonths: months a season runs.
 * - startDay: the day of the month later seasons start; 0 keeps the saved
 *   start date's day.
 * - monthNames: the label's name by the month a season starts.
 * - monthThemes: the holiday dress by that month, for a season whose theme
 *   is "auto" (absent: it dresses by its name and month, as before).
 */
export interface SeasonSchedule {
	lengthMonths?: number;
	monthNames?: readonly string[];
	monthThemes?: readonly string[];
	startDay?: number;
}

/** Season id for a season the schedule started. */
export function automatedSeasonId(number: number): string {
	return `season-${number}`;
}

/** A saved season's own last day as a UTC day, when it is on or after its start. */
function ownEndMs(season: SeasonConfig): number | null {
	const end = season.endDate ? parseIsoDate(season.endDate) : null;
	const start = parseIsoDate(season.startDate);
	if (!(end && start)) {
		return null;
	}
	const endMs = Date.UTC(end.year, end.month, end.day);
	return endMs < Date.UTC(start.year, start.month, start.day) ? null : endMs;
}

/** The day after a saved season's own end date, the monthly chain's first
 * day, or null when the season has no end date of its own. */
export function chainStartDate(season: SeasonConfig): string | null {
	const endMs = ownEndMs(season);
	return endMs === null ? null : isoDate(new Date(endMs + DAY_MS));
}

/**
 * The season in force at `now`. Manual seasons come back unchanged. In
 * automated mode the answer is the season of the month `now` falls in; before
 * the saved start date it is the saved season itself. The saved season keeps
 * its own id and label; later ones get a generated id and label.
 *
 * A saved season with its own end date runs from its start to that date (the
 * launch season, longer than a month); the monthly chain starts the day after,
 * numbered on from the saved season.
 */
export function resolveSeason(
	season: SeasonConfig,
	now: Date = new Date(),
	schedule: SeasonSchedule = {}
): SeasonConfig {
	if (season.mode !== "automated" || !parseIsoDate(season.startDate)) {
		return season;
	}
	const endMs = ownEndMs(season);
	if (endMs === null) {
		return monthlySeason(season, now, schedule, true);
	}
	if (now.getTime() < endMs + DAY_MS) {
		const theme =
			schedule.monthThemes?.[Number(season.startDate.slice(5, 7)) - 1];
		return withScheduleTheme(season, theme);
	}
	const first: SeasonConfig = {
		...season,
		endDate: null,
		number: season.number + 1,
		startDate: isoDate(new Date(endMs + DAY_MS)),
	};
	return monthlySeason(first, now, schedule, false);
}

function withScheduleTheme(
	season: SeasonConfig,
	theme: string | undefined
): SeasonConfig {
	return theme && (season.theme === undefined || season.theme === "auto")
		? { ...season, theme: theme as NonNullable<SeasonConfig["theme"]> }
		: season;
}

/**
 * The season of a monthly chain that starts with `season`. `keepFirst` keeps
 * the first season's own id and label (the saved season); otherwise every
 * season of the chain gets a generated one.
 */
function monthlySeason(
	season: SeasonConfig,
	now: Date,
	schedule: SeasonSchedule,
	keepFirst: boolean
): SeasonConfig {
	const anchor = parseIsoDate(season.startDate);
	if (!anchor) {
		return season;
	}
	const length = Math.max(1, Math.floor(schedule.lengthMonths ?? 1));
	const laterDay =
		schedule.startDay && schedule.startDay > 0 ? schedule.startDay : anchor.day;
	// The start of the season `index` seasons after the saved one.
	const startOf = (index: number) =>
		addMonths(
			anchor.year,
			anchor.month,
			index === 0 ? anchor.day : laterDay,
			index * length
		);
	const nowMs = now.getTime();
	// Seasons between the anchor month and now, stepped back once if this
	// season's start day is still ahead.
	const months =
		(now.getUTCFullYear() - anchor.year) * 12 +
		(now.getUTCMonth() - anchor.month);
	let index = Math.floor(months / length);
	if (index < 0) {
		index = 0;
	} else if (startOf(index).getTime() > nowMs) {
		index = Math.max(0, index - 1);
	}
	const start = startOf(index);
	const nextStart = startOf(index + 1);
	const end = new Date(nextStart.getTime() - DAY_MS);
	const number = season.number + index;
	const own = keepFirst && index === 0;
	return withScheduleTheme(
		{
			...season,
			endDate: isoDate(end),
			id: own ? season.id : automatedSeasonId(number),
			label: own
				? season.label
				: automatedSeasonLabel(number, start, schedule.monthNames),
			number,
			startDate: isoDate(start),
		},
		schedule.monthThemes?.[start.getUTCMonth()]
	);
}

/**
 * Whether progress a game server tagged with `seasonNumber` belongs to the
 * season in force. Progress from before seasons were tagged counts as Season
 * 0, the number every game server used until then. Season XP, season pass
 * levels, season contracts and the season leaderboard all start over when the
 * number changes.
 */
export function isCurrentSeasonProgress(
	seasonNumber: unknown,
	currentNumber: number
): boolean {
	const stored =
		typeof seasonNumber === "number" &&
		Number.isInteger(seasonNumber) &&
		seasonNumber >= 0
			? seasonNumber
			: 0;
	return stored === currentNumber;
}

/** The payout period of a season contract in one season. */
export function seasonContractPeriod(seasonNumber: number): string {
	return `season-${seasonNumber}`;
}

/** The next few seasons the schedule will start, for the admin preview. */
export function upcomingSeasons(
	season: SeasonConfig,
	now: Date = new Date(),
	count = 3,
	schedule: SeasonSchedule = {}
): SeasonConfig[] {
	const current = resolveSeason(season, now, schedule);
	if (season.mode !== "automated" || !current.endDate) {
		return [];
	}
	const seasons: SeasonConfig[] = [];
	let cursor = current;
	for (let step = 0; step < count && cursor.endDate; step++) {
		const nextDay = new Date(
			Date.parse(`${cursor.endDate}T00:00:00Z`) + DAY_MS
		);
		cursor = resolveSeason(season, nextDay, schedule);
		seasons.push(cursor);
	}
	return seasons;
}
