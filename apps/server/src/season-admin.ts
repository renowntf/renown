import { chainStartDate, type SeasonConfig } from "@renown/game-data";
import { z } from "zod";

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
// - The answer also carries `version`, the time of the last write. A save
//   sends it back and only writes over that version (config-store.ts).
// - `saved` says that the save the page asks about is the stored one
//   (config-log.ts).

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

const versionSchema = z.object({ version: z.iso.datetime().nullable() });

/** The version a save was made from: null when none was stored, undefined
 * when the page sent none. */
export function savedVersion(body: unknown): Date | null | undefined {
	const parsed = versionSchema.safeParse(body);
	if (!parsed.success) {
		return undefined;
	}
	return parsed.data.version === null ? null : new Date(parsed.data.version);
}

/** A saved config without the answer-only fields. */
export function withoutSeasonAnswer(body: unknown): unknown {
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return body;
	}
	const {
		[SEASON_MONTHLY_FROM]: _answer,
		playlistOverrides: _edits,
		saved: _saved,
		version: _version,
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
