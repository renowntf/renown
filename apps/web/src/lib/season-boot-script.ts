// A line for the top of the page (layout.tsx): marks <html data-season>
// before anything is drawn, with the theme season-theme.ts picks: a
// ?season-theme preview, the theme the API last sent on this device, else
// the default season's. The festive rules (smissmas.css) are then in the
// first paint, and nothing moves when seasonal-effects.tsx marks it again
// once the page's code has loaded (it moved the lobby's strips and buttons
// down, a layout shift).

import {
	DEFAULT_SEASON,
	resolveSeasonalTheme,
	SEASONAL_THEME_IDS,
} from "@renown/game-data";

/** Where season-theme.ts keeps the theme the API last sent. */
export const SEASON_THEME_KEY = "renown.season-theme";

export function seasonBootScript(now: Date = new Date()): string {
	const ids = JSON.stringify(SEASONAL_THEME_IDS);
	const key = JSON.stringify(SEASON_THEME_KEY);
	const fallback = JSON.stringify(resolveSeasonalTheme(DEFAULT_SEASON, now).id);
	return [
		`var ids=${ids},t=null;`,
		'try{t=new URLSearchParams(location.search).get("season-theme")}catch(e){}',
		`if(ids.indexOf(t)<0){try{t=localStorage.getItem(${key})}catch(e){}}`,
		`if(ids.indexOf(t)<0)t=${fallback};`,
		'document.documentElement.setAttribute("data-season",t)',
	].join("");
}
