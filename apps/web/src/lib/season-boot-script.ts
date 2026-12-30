// A line for the top of the page (layout.tsx): marks <html data-season>
// before anything is drawn, with the theme season-theme.ts picks: a
// ?season-theme preview, the theme the API last sent on this device, else
// the default season's. The festive rules (smissmas.css) are then in the
// first paint, and nothing moves when seasonal-effects.tsx marks it again
// once the page's code has loaded (it moved the lobby's strips and buttons
// down, a layout shift).
//
// The theme the API sent is kept with the calendar's theme of that day
// ("winter|winter") and holds only while the calendar still says the same:
// without that, a visitor of December had snow and Smissmas in February.

import {
	DEFAULT_SEASON,
	resolveSeasonalTheme,
	SEASONAL_THEME_IDS,
	type SeasonalThemeId,
	seasonalThemeById,
} from "@renown/game-data";

/** Where season-theme.ts keeps the theme the API last sent. */
export const SEASON_THEME_KEY = "renown.season-theme";

const DAY_MS = 86_400_000;
/** Any leap year: it has every day the calendar can ask about. */
const LEAP_YEAR = 2028;

/** The default season's theme on a day, by the UTC date. */
export function calendarTheme(now: Date): SeasonalThemeId {
	return resolveSeasonalTheme(DEFAULT_SEASON, now).id;
}

/** What is kept on the device for a theme the API sent now. */
export function themeToKeep(theme: SeasonalThemeId, now: Date): string {
	return `${theme}|${calendarTheme(now)}`;
}

/** The theme kept on the device, or null once the calendar moved on. */
export function keptTheme(
	kept: string | null,
	now: Date
): SeasonalThemeId | null {
	const [theme, calendar] = (kept ?? "").split("|");
	return calendar === calendarTheme(now)
		? (seasonalThemeById(theme)?.id ?? null)
		: null;
}

/** The year's themes as [first day, theme], a day written as month * 100 +
 *  day with January as 0, so the page looks up its own date. */
function yearOfThemes(): [number, SeasonalThemeId][] {
	const year: [number, SeasonalThemeId][] = [];
	for (
		let day = new Date(Date.UTC(LEAP_YEAR, 0, 1));
		day.getUTCFullYear() === LEAP_YEAR;
		day = new Date(day.getTime() + DAY_MS)
	) {
		const theme = calendarTheme(day);
		if (year.at(-1)?.[1] !== theme) {
			year.push([day.getUTCMonth() * 100 + day.getUTCDate(), theme]);
		}
	}
	return year;
}

export function seasonBootScript(): string {
	const ids = JSON.stringify(SEASONAL_THEME_IDS);
	const key = JSON.stringify(SEASON_THEME_KEY);
	const year = JSON.stringify(yearOfThemes());
	return [
		`(function(){var ids=${ids},t=null,c="",k=[],d=new Date(),n=d.getUTCMonth()*100+d.getUTCDate();`,
		`${year}.forEach(function(e){if(n>=e[0])c=e[1]});`,
		'try{t=new URLSearchParams(location.search).get("season-theme")}catch(e){}',
		`if(ids.indexOf(t)<0){try{k=(localStorage.getItem(${key})||"").split("|")}catch(e){}t=k[1]===c?k[0]:c}`,
		"if(ids.indexOf(t)<0)t=c;",
		'document.documentElement.setAttribute("data-season",t)})();',
	].join("");
}
