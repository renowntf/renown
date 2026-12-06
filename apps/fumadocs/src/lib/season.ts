/*
 * The season's holiday dress, for the docs. The main site reads the theme
 * from the API (apps/web components/season-theme.ts); the manual has no API,
 * so it follows the calendar the API falls back on (getSeasonalTheme in
 * @renown/game-data): winter, which is Smissmas, from 1 December to 7
 * January, by the UTC date.
 *
 * `?season-theme=winter` (or any other value, for none) dresses one page view
 * without waiting for the date, as on the main site.
 *
 * It runs in the document head, before the first paint, so the event's tab
 * and the snow never pop in. styles/site-header.css, wordmark.css and
 * landing.css key on <html data-season="winter">.
 */
export const SEASON_DRESS_SCRIPT = `(function(){try{var p=new URLSearchParams(location.search).get("season-theme"),d=new Date(),m=d.getUTCMonth(),n=d.getUTCDate(),s=p||(m===11||(m===0&&n<=7)?"winter":"");if(s==="winter"){document.documentElement.setAttribute("data-season","winter")}}catch(e){}})();`;

/** The same check as the script above, for code that runs after hydration. */
export function currentSeason(override?: string | null): "winter" | null {
	if (override) {
		return override === "winter" ? "winter" : null;
	}
	const now = new Date();
	const month = now.getUTCMonth();
	const inWinter = month === 11 || (month === 0 && now.getUTCDate() <= 7);
	return inWinter ? "winter" : null;
}
