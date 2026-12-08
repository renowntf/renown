// The Renown Major Update: The Foundry, in words, and the way to its page:
// one source for every place that points at it. The update goes by its name,
// never by a season: "Season 0" is said in the header of /season-0 alone,
// and everywhere else the only season number is the running season's, read
// from the season config. The page's own header (season-hero.tsx),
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
	/** The line over the name in the update page's own header, and nowhere
	 * else (season-hero.tsx). */
	season: "Season 0",
	/** The button to the event's part of the page. */
	smissmasCta: "The Smissmas part",
	smissmasHref: "/season-0#smissmas",
} as const;

/** "The Renown Major Update: The Foundry", the update's full name: page
 * titles, share text, the link card and llms.txt. */
export const SEASON_UPDATE_TITLE = `${SEASON_UPDATE.kicker}: ${SEASON_UPDATE.name}`;
