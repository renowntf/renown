/*
 * The docs home's shelves: the manual's sections as striped timber panels,
 * each a few pages by slug. Titles and descriptions come from the pages
 * themselves; tests/docs-links.test.ts fails when a slug has no page.
 */
export interface Shelf {
	blurb: string;
	eyebrow: string;
	slugs: readonly string[];
	title: string;
}

export const SHELVES: readonly Shelf[] = [
	{
		blurb:
			"Playlists and maps, the party and the queue, what a run pays and the chat commands.",
		eyebrow: "Playing",
		slugs: [
			"game-modes",
			"rotations",
			"lobby-and-queue",
			"mission-debrief",
			"daily-duty",
			"commands",
		],
		title: "In the field",
	},
	{
		blurb: "Contracts, season and career levels, seasons, the pass and drops.",
		eyebrow: "Progress",
		slugs: [
			"contracts",
			"contracts-rotation",
			"progression",
			"seasons",
			"season-pass",
			"drops-and-upgrades",
		],
		title: "Contracts and levels",
	},
	{
		blurb: "Cosmetics, the Collector's Book, public profiles and Records.",
		eyebrow: "Items",
		slugs: [
			"cosmetics",
			"collector-book",
			"robot-heads",
			"profiles-and-activity",
			"stats",
			"birthdays",
		],
		title: "Items and people",
	},
];
