// The Renown Major Update: The Foundry, in words, and the way to its page:
// one source for every place that points at it. Outside its own page the
// update goes by its name only; "Season 0" is said on /season-0 alone, so
// the site never shows two season numbers at once (Season 1 · Smissmas is
// the running season). The page's own header (season-hero.tsx),
// the poster at the top of the event tab (portal/season-update-card.tsx),
// the banner at the top of the lobby's Today list (lobby/today-season.tsx)
// and the event board's button (portal/smissmas-board.tsx).

export const SEASON_UPDATE = {
	/** The poster's picture: Coal Town by night. */
	art: "/assets/tf2/art/coal-town-night.webp",
	/** The button to the page. */
	cta: "See the update",
	/** The update page. */
	href: "/season-0",
	/** The sticker over the title. */
	kicker: "The Renown Major Update",
	/** The first sentence: on its own, the banner's one line. */
	lead: "The robots are back, and this time it counts.",
	/** What follows the lead on the poster. */
	more: "See everything the update brings, part by part.",
	/** The update's name, the title under the sticker. */
	name: "The Foundry",
	/** Only for the update page itself (/season-0). */
	season: "Season 0",
	/** The button to the event's part of the page. */
	smissmasCta: "The Smissmas part",
	smissmasHref: "/season-0#smissmas",
} as const;

/** "Season 0: The Foundry", the update page's own title (/season-0 only). */
export const SEASON_UPDATE_TITLE = `${SEASON_UPDATE.season}: ${SEASON_UPDATE.name}`;

/** "The Renown Major Update: The Foundry", its name everywhere else. */
export const SEASON_UPDATE_NAME = `${SEASON_UPDATE.kicker}: ${SEASON_UPDATE.name}`;
