// The season update in words, and the way to its page: one source for
// every place that points at it. The page's own header (season-hero.tsx),
// the poster at the top of the event tab (portal/season-update-card.tsx),
// the banner at the top of the lobby's Today list (lobby/today-season.tsx)
// and the event board's button (portal/smissmas-board.tsx). The season's
// name is the season config's (game-data season-config.ts): screens with a
// portal snapshot pass its season, static pages read DEFAULT_SEASON.

import {
	DEFAULT_SEASON,
	type SeasonConfig,
	seasonLabelParts,
} from "@renown/game-data";

/** The season and its name, as the update shows them over each other. */
export function seasonUpdateName(
	season: Pick<SeasonConfig, "label" | "number"> = DEFAULT_SEASON
): { name: string; season: string } {
	const parts = seasonLabelParts(season);
	return { name: parts.name ?? parts.season, season: parts.season };
}

const DEFAULT_NAME = seasonUpdateName();

export const SEASON_UPDATE = {
	/** The poster's picture: Coal Town by night. */
	art: "/assets/tf2/art/coal-town-night.webp",
	/** The button to the page. */
	cta: "See the update",
	/** The update page. */
	href: "/season-0",
	/** The sticker over the title. */
	kicker: "The Renown major update",
	/** The first sentence: on its own, the banner's one line. */
	lead: "The robots are back, and this time it counts.",
	/** What follows the lead on the poster. */
	more: "See everything the update brings, part by part.",
	/** The update's name, under the season. */
	name: DEFAULT_NAME.name,
	season: DEFAULT_NAME.season,
	/** The button to the event's part of the page. */
	smissmasCta: "The Smissmas part",
	smissmasHref: "/season-0#smissmas",
} as const;

/** "Season 1: Smissmas", for a page title. */
export const SEASON_UPDATE_TITLE = `${SEASON_UPDATE.season}: ${SEASON_UPDATE.name}`;
