/*
 * The season Renown runs now, for the manual. The one source of truth is the
 * season config the API serves (DEFAULT_SEASON in packages/game-data
 * season-config.ts); the docs app does not depend on that package, so these
 * are its values, and tests/season-now.test.ts fails the moment the two
 * differ. Every page names the season from here: the update card and links
 * (lib/layout.shared.tsx) and the page text, through the tokens that
 * lib/remark-season.ts fills in at build time.
 */
export const SEASON_NOW = {
	endDate: "2027-01-15",
	label: "Season 1 · Smissmas",
	number: 1,
	passLevels: 100,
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

/** The label in its two parts, as the main site splits it: "Season 1" and
 * "Smissmas" (game-data seasonLabelParts). */
export function seasonNowParts(): { name: string; season: string } {
	const [head = "", ...rest] = SEASON_NOW.label.split(" · ");
	const season = head.trim() === "" ? `Season ${SEASON_NOW.number}` : head;
	const name = rest.join(" · ").trim();
	return { name: name === "" ? season : name, season };
}

/** What each page token becomes. */
export const SEASON_TOKENS: Readonly<Record<string, string>> = {
	"%pass-levels%": String(SEASON_NOW.passLevels),
	"%season%": SEASON_NOW.label,
	"%season-dates%": `${longDate(SEASON_NOW.startDate)} to ${longDate(SEASON_NOW.endDate)}`,
};
