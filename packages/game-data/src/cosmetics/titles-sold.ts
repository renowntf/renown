// The titles on the Titles shelf of the Mann Co. Catalog (#282): bought with
// Australium bars, worn in the title slot like an earned one. Every worn title
// shows next to the merc's name in chat and over their head in game
// (title_text.inc in the plugin). Ranks, medals and feats stay earned only.

import { bars, kebab } from "./builders";
import type { CosmeticItem } from "./types";

/** Priced like the nameplates, the card's other small item: 9 to 18 bars. */
const PLAIN_TITLE_BARS = 9;
const BOLD_TITLE_BARS = 18;

/** Name, blurb and price. A name fits the plugin's 47 bytes and is plain
 *  ASCII, so the text over the head can draw every letter. */
const SOLD_TITLES: readonly [string, string, number][] = [
	["Hired Gun", "Paid by the robot.", PLAIN_TITLE_BARS],
	["Freelancer", "No contract, no boss, no refunds.", PLAIN_TITLE_BARS],
	["Wrench Jockey", "Hit it until it works.", PLAIN_TITLE_BARS],
	["Sandvich Enjoyer", "Lunch comes before the hatch.", PLAIN_TITLE_BARS],
	["Robot Recycler", "Every wave is scrap day.", PLAIN_TITLE_BARS],
	["Gibus Veteran", "Everyone started somewhere.", PLAIN_TITLE_BARS],
	["Spare Parts", "Some assembly was required.", PLAIN_TITLE_BARS],
	[
		"Upgrade Station Regular",
		"The station knows your order.",
		PLAIN_TITLE_BARS,
	],
	["Credit to Team", "Heavy said so himself.", BOLD_TITLE_BARS],
	["Mann of Action", "Two n's, no waiting.", BOLD_TITLE_BARS],
	["Point Defender", "The bomb stops here.", BOLD_TITLE_BARS],
	["Employee of the Month", "Your photo is by the door.", BOLD_TITLE_BARS],
];

/** The titles bars buy, in catalog order. */
export const soldTitles: CosmeticItem[] = SOLD_TITLES.map(
	([name, blurb, price]) => ({
		blurb,
		id: `title-${kebab(name)}`,
		kind: "title",
		name,
		quality: "unique",
		source: bars(price),
	})
);
