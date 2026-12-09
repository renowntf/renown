// The season Renown runs: its dates, pass length and theme setting.

import { LAUNCH_UPDATE } from "./launch-update";
import type { PremiumColumnMode } from "./season-pass";
import type { SeasonalThemeSetting } from "./seasonal-themes";

export interface SeasonConfig {
	endDate: string | null;
	id: string;
	label: string;
	/** "automated" starts a new season every calendar month; see season-schedule.ts. */
	mode?: "automated" | "manual";
	number: number;
	passLevels: number;
	/**
	 * The season pass's premium column (Renown Plus), the one switch for it:
	 * absent or "hidden" while Plus is not on sale, so no page and no API
	 * answer shows the column or the word Plus; "on" opens it the day Plus is
	 * sold. A saved "preview" (the old greyed column) reads as hidden. Read it
	 * with `premiumColumnOf` (season-pass.ts).
	 */
	premiumColumn?: PremiumColumnMode;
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

// The launch season, the one source of the season's name, dates and pass
// length. The preseason before it (August to November 2026 on the old
// servers) was season 0. Season 1 runs from launch day to its own end date, then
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

/** A season label in its two parts: "Season 1 · Smissmas" is "Season 1" and "Smissmas". */
export interface SeasonLabelParts {
	/** The season's name, or null when the label has none. */
	name: string | null;
	/** "Season 1". */
	season: string;
}

/**
 * The parts of a season's label. Every page that names the season reads them
 * from the season config (the one the API serves), never from its own words.
 */
export function seasonLabelParts(
	season: Pick<SeasonConfig, "label" | "number">
): SeasonLabelParts {
	const [head = "", ...rest] = season.label.split(" · ");
	const name = rest.join(" · ").trim();
	return {
		name: name === "" ? null : name,
		season: head.trim() === "" ? `Season ${season.number}` : head.trim(),
	};
}

/** The parts of DEFAULT_SEASON's label, for pages built without a snapshot. */
export const DEFAULT_SEASON_PARTS = seasonLabelParts(DEFAULT_SEASON);

/**
 * The words for a season key ("season-0", a season's id) that an item, a
 * contract or a record carries: the launch update's short name for its key,
 * the running season's label (from the season config the API serves) for its
 * id, and null for any other key, so no page builds a season number itself.
 */
export function seasonKeyLabel(
	key: string,
	season: Pick<SeasonConfig, "id" | "label">
): string | null {
	if (key === LAUNCH_UPDATE.seasonKey) {
		return LAUNCH_UPDATE.shortName;
	}
	const label = season.label.trim();
	return key === season.id && label !== "" ? label : null;
}
