/*
 * The launch season, for the manual. The one source of truth is the
 * season config the API serves (DEFAULT_SEASON in packages/game-data
 * season-config.ts); the docs app does not depend on that package, so these
 * are its values, and tests/season-now.test.ts fails the moment the two
 * differ. Every page names the season from here, through the tokens that
 * lib/remark-season.ts fills in at build time. The manual is built ahead of
 * time and the season changes by itself every month after this one, so a page
 * calls it the launch season, never the one in force. The pass length is not
 * here: Admin can change it on the live season any day, so the pages say it
 * without a number.
 */
export const SEASON_NOW = {
	endDate: "2027-01-15",
	label: "Season 1 · Smissmas",
	number: 1,
	startDate: "2026-12-01",
} as const;

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
] as const;

/** "2026-12-01" as "1 December 2026". */
export function longDate(iso: string): string {
	const [year, month, day] = iso.split("-").map(Number);
	return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

/** What each page token becomes. */
export const SEASON_TOKENS: Readonly<Record<string, string>> = {
	"%season-dates%": `${longDate(SEASON_NOW.startDate)} to ${longDate(SEASON_NOW.endDate)}`,
	"%season%": SEASON_NOW.label,
};
