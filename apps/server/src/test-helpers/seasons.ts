import { DEFAULT_SEASON, type SeasonConfig } from "@renown/game-data";

// Season configs the season tests save, beside the launch season that
// DEFAULT_SEASON is (Season 1, 1 December 2026 to 15 January 2027).

/**
 * A season saved without an end date: the monthly chain from it. 20 November
 * 2026 is in Season 3 (November), 1 December 2026 starts Season 4
 * (Smissmas) and 2 January 2027 is in Season 5.
 */
export const MONTHLY_FROM_AUGUST: SeasonConfig = {
	...DEFAULT_SEASON,
	endDate: null,
	id: "season-0",
	label: "Season 0",
	mode: "automated",
	number: 0,
	startDate: "2026-08-01",
};
