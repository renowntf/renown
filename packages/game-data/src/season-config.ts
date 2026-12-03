// The season Renown runs: its dates, pass length and theme setting.

import type { SeasonalThemeSetting } from "./seasonal-themes";

export interface SeasonConfig {
	endDate: string | null;
	id: string;
	label: string;
	/** "automated" starts a new season every calendar month; see season-schedule.ts. */
	mode?: "automated" | "manual";
	number: number;
	passLevels: number;
	startDate: string;
	/**
	 * The holiday dress the site and the season wear: "winter" is Smissmas
	 * (snow, string lights, the B.M.O.C. on the robots, the Smissmas contracts
	 * and rewards), "halloween" is Scream Fortress, and so on. "auto", the
	 * default when absent, follows TF2's calendar on the site
	 * (`resolveSeasonalTheme`), and the season pass keys its own theme to the
	 * season's name, then its month (season-pass.ts). Admin can pin one theme
	 * instead.
	 */
	theme?: SeasonalThemeSetting;
}

// The launch season. Season 0 was the preseason (August to November 2026 on
// the old servers). Season 1 runs from launch day to its own end date, then
// a new season starts every month (season-schedule.ts). Admin sets both dates.
export const DEFAULT_SEASON: SeasonConfig = {
	endDate: "2027-01-15",
	id: "season-1",
	label: "Season 1 · Smissmas",
	mode: "automated",
	number: 1,
	passLevels: 100,
	startDate: "2026-12-01",
	// Keyed to the season and the calendar: the Smissmas season and 1 December
	// to 6 January wear the winter theme. Admin can pin a theme instead.
	theme: "auto",
};
