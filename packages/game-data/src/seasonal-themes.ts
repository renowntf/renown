// The holiday dress of the site and the season: Foundry, Scream Fortress,
// Summer and Smissmas, picked by Admin or by TF2's calendar.

import { type SeasonConfig, seasonLabelParts } from "./season-config";
import { SMISSMAS_SEASON_NAME, SMISSMAS_TAGLINE } from "./smissmas";

export type SeasonalThemeId = "foundry" | "halloween" | "summer" | "winter";

/** A season's theme setting: one theme, or "auto" for the season's event
 *  name and TF2's calendar. */
export type SeasonalThemeSetting = SeasonalThemeId | "auto";

export const SEASONAL_THEME_IDS: readonly SeasonalThemeId[] = [
	"foundry",
	"halloween",
	"summer",
	"winter",
];

export interface SeasonalThemeDefinition {
	announcement: string;
	backgroundImageUrl: string;
	characterImageUrl: string;
	holiday: "Halloween" | "Summer" | "Winter" | null;
	id: SeasonalThemeId;
	label: string;
	/** The event's name, shown after the season while the theme is on
	 *  (seasonDisplayLabel) unless the season's label already names it.
	 *  Absent on themes that keep the season's own name. */
	seasonName?: string;
	/** One line under the holiday name, in the voice of the event. */
	tagline?: string;
}

const RENOWN_MENU_CHARACTER_URL =
	"https://wiki.teamfortress.com/w/images/9/98/Main_menu_mvm_heavy_bot.png";

const RENOWN_SEASONAL_CHARACTER_URLS: Record<SeasonalThemeId, string> = {
	foundry: RENOWN_MENU_CHARACTER_URL,
	halloween:
		"https://wiki.teamfortress.com/w/images/5/57/Main_menu_zombie_heavy.png",
	summer: "https://wiki.teamfortress.com/w/images/d/d3/Main_menu_scout.png",
	winter:
		"https://wiki.teamfortress.com/w/images/f/ff/Main_menu_xms2023_krampus.png",
};

const SEASONAL_THEMES: Readonly<
	Record<SeasonalThemeId, SeasonalThemeDefinition>
> = {
	foundry: {
		announcement:
			"The season is live: stock MvM maps lead the rotation and every credit is XP.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/f/f1/Background_mvm_widescreen.png",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.foundry,
		holiday: null,
		id: "foundry",
		label: "Foundry cycle",
	},
	halloween: {
		announcement:
			"Scream Fortress rules are active: spell drops, skeletons, and seasonal contracts are live.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/0/0d/Background_halloween_2015_widescreen.jpg",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.halloween,
		holiday: "Halloween",
		id: "halloween",
		label: "Scream Fortress",
	},
	summer: {
		announcement:
			"The summer operation is warming up: bonus events and bright-weather maps are in rotation.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/9/99/Background_summer2023_widescreen.png",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.summer,
		holiday: "Summer",
		id: "summer",
		label: "Summer operation",
	},
	winter: {
		announcement:
			"Smissmas supply is in: seasonal cosmetics and winter contracts are on rotation.",
		backgroundImageUrl:
			"https://wiki.teamfortress.com/w/images/e/ef/Background_xmas2023_widescreen.png",
		characterImageUrl: RENOWN_SEASONAL_CHARACTER_URLS.winter,
		holiday: "Winter",
		id: "winter",
		label: "Smissmas operation",
		seasonName: SMISSMAS_SEASON_NAME,
		tagline: SMISSMAS_TAGLINE,
	},
};

/** A theme by its id, or null for anything that is not one. */
export function seasonalThemeById(id: unknown): SeasonalThemeDefinition | null {
	return typeof id === "string" &&
		(SEASONAL_THEME_IDS as readonly string[]).includes(id)
		? SEASONAL_THEMES[id as SeasonalThemeId]
		: null;
}

/** The theme setting a season carries; absent or unknown is "auto". */
export function seasonThemeSetting(
	season: Pick<SeasonConfig, "theme">
): SeasonalThemeSetting {
	const own = season.theme;
	return own === "auto" || seasonalThemeById(own)
		? (own as SeasonalThemeSetting)
		: "auto";
}

/**
 * The theme a season wears on a date: the theme Admin pinned, else TF2's
 * calendar, as the API's portal snapshot does. The season's name does not
 * change it: the launch season, "Season 1 · Smissmas", runs to mid January
 * and wears winter only from 1 December to 7 January.
 */
export function resolveSeasonalTheme(
	season: Pick<SeasonConfig, "label" | "theme">,
	date: Date
): SeasonalThemeDefinition {
	const setting = seasonThemeSetting(season);
	if (setting !== "auto") {
		return SEASONAL_THEMES[setting];
	}
	return getSeasonalTheme(date);
}

/** The season's label with the event's name while its theme is on: the
 *  config's season part, then the event ("Season 2 · Smissmas" for a
 *  "Season 2 · January 2027" label). A label that already names it is kept
 *  as it is. */
export function seasonDisplayLabel(
	season: Pick<SeasonConfig, "label" | "number">,
	theme: Pick<SeasonalThemeDefinition, "seasonName"> | null | undefined
): string {
	const name = theme?.seasonName;
	if (!name || season.label.toLowerCase().includes(name.toLowerCase())) {
		return season.label;
	}
	return `${seasonLabelParts(season).season} · ${name}`;
}

export function getSeasonalTheme(date: Date): SeasonalThemeDefinition {
	const month = date.getUTCMonth();
	const day = date.getUTCDate();
	if (month === 9 || (month === 10 && day <= 7)) {
		return SEASONAL_THEMES.halloween;
	}
	if (month === 11 || (month === 0 && day <= 7)) {
		return SEASONAL_THEMES.winter;
	}
	if (month === 6 || (month === 7 && day <= 14)) {
		return SEASONAL_THEMES.summer;
	}
	return SEASONAL_THEMES.foundry;
}
