import { chainStartDate, type SeasonConfig } from "@renown/game-data";

// Admin > Season: the season dates an admin may save, and the line the
// admin page shows under them.
//
// - Automated mode takes an end date: the saved season (the launch season)
//   runs to it, then a new season starts every month from the day after
//   (game-data season-schedule.ts). Without one, every season is a month.
// - An end date must be after the start date, in either mode.
// - The config answer carries `seasonMonthlyFrom`, the first day of the
//   monthly seasons ("then monthly from 2027-01-16"); null in manual mode.
//   The admin page sends the config back as it got it, so a save drops the
//   field before checking the config.

export const SEASON_MONTHLY_FROM = "seasonMonthlyFrom";

/** The first day of the monthly seasons, or null when nothing rolls over. */
export function seasonMonthlyFrom(season: SeasonConfig): string | null {
	if (season.mode !== "automated") {
		return null;
	}
	return chainStartDate(season) ?? season.startDate;
}

/** The config answer with the monthly line's date. */
export function withSeasonMonthlyFrom<Config extends { season: SeasonConfig }>(
	config: Config
): Config & { seasonMonthlyFrom: string | null } {
	return { ...config, seasonMonthlyFrom: seasonMonthlyFrom(config.season) };
}

/** A saved config without the answer-only fields (this one and `saved`). */
export function withoutSeasonAnswer(body: unknown): unknown {
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return body;
	}
	const {
		[SEASON_MONTHLY_FROM]: _answer,
		playlistOverrides: _edits,
		saved: _saved,
		...rest
	} = body as Record<string, unknown>;
	return rest;
}

/** What is wrong with a season's dates, in words, or undefined. */
export function seasonDatesProblem(
	season: Pick<SeasonConfig, "endDate" | "startDate">
): string | undefined {
	if (season.endDate && season.endDate <= season.startDate) {
		return "The season's end date must be after its start date";
	}
	return undefined;
}
