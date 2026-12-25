// Chat emotes: `:name:` in a line shows a small TF2-style icon the site
// already has (class emblems, robots, bosses, items). Those are free for
// everyone. The "Season pass" group holds the stickers a season pass pays
// (season-pass-build.ts): only a merc who claimed one can write it, and
// everyone sees it in the line. Nothing here is sold. The picker shows the
// emotes by group, in this order.

import { robotHeadStillUrl } from "./robot-head-urls";
import { FREE_PASS_ITEMS } from "./season-pass-build";

export type ChatEmoteGroup =
	| "classes"
	| "robots"
	| "bosses"
	| "items"
	| "season-pass";

export interface ChatEmote {
	group: ChatEmoteGroup;
	label: string;
	name: string;
	/** A site asset path. */
	src: string;
}

export const CHAT_EMOTE_GROUPS: readonly {
	id: ChatEmoteGroup;
	label: string;
}[] = [
	{ id: "classes", label: "Classes" },
	{ id: "robots", label: "Robots" },
	{ id: "bosses", label: "Bosses" },
	{ id: "items", label: "Items" },
	{ id: "season-pass", label: "Season pass" },
];

const tfClass = (name: string, label: string): ChatEmote => ({
	group: "classes",
	label,
	name,
	src: `/assets/tf2/class-${name}.png`,
});

const robot = (name: string, file: string, label: string): ChatEmote => ({
	group: "robots",
	label,
	name,
	src: `/assets/renown/robots/${file}.png`,
});

/** A robot by its head, named by its look (robot-head-stills.ts). */
const robotHead = (name: string, look: string, label: string): ChatEmote => ({
	group: "robots",
	label,
	name,
	src: robotHeadStillUrl(look),
});

const boss = (name: string, file: string, label: string): ChatEmote => ({
	group: "bosses",
	label,
	name,
	src: `/assets/renown/bosses/${file}.png`,
});

const item = (name: string, src: string, label: string): ChatEmote => ({
	group: "items",
	label,
	name,
	src,
});

const NOT_IN_A_NAME = /[^a-z0-9]+/g;
const NAME_EDGES = /^_|_$/g;

/** The stickers the free pass column pays, each with the ids a claim of it
 * may have put in the wallet. "Ho Ho Ho" is written `:ho_ho_ho:`. */
const PASS_EMOTES = FREE_PASS_ITEMS.flatMap(
	({ passId, reward }): { emote: ChatEmote; itemIds: readonly string[] }[] =>
		reward.kind === "emote" && reward.image
			? [
					{
						emote: {
							group: "season-pass",
							label: reward.label,
							name: reward.label
								.toLowerCase()
								.replace(NOT_IN_A_NAME, "_")
								.replace(NAME_EDGES, ""),
							src: reward.image,
						},
						itemIds: [reward.cosmeticId, passId],
					},
				]
			: []
);

export const CHAT_EMOTES: readonly ChatEmote[] = [
	tfClass("scout", "Scout"),
	tfClass("soldier", "Soldier"),
	tfClass("pyro", "Pyro"),
	tfClass("demoman", "Demoman"),
	tfClass("heavy", "Heavy"),
	tfClass("engineer", "Engineer"),
	tfClass("medic", "Medic"),
	tfClass("sniper", "Sniper"),
	tfClass("spy", "Spy"),
	robotHead("tank", "tank", "Tank"),
	robotHead("buster", "sentry_buster", "Sentry Buster"),
	robotHead("giant", "heavy_boss", "Giant Heavy"),
	robotHead("deflector", "heavy.robo_ushanka", "Deflector Heavy"),
	robotHead("uber", "medic", "Uber Medic"),
	robotHead("crits", "soldier", "Crit Soldier"),
	robotHead("samurai", "demo.demo_shogun_kabuto", "Samurai Demo"),
	robot("blimp", "special_blimp", "Blimp"),
	robot("teleporter", "teleporter", "Teleporter"),
	boss("horsemann", "horsemann", "Horseless Headless Horsemann"),
	boss("monoculus", "monoculus", "Monoculus"),
	boss("merasmus", "merasmus", "Merasmus"),
	boss("skeleton", "skeleton_king", "Skeleton King"),
	item("credits", "/assets/tf2/mvm-credits.webp", "Credits"),
	item("australium", "/assets/tf2/australium-bar.png", "Australium"),
	item("spellbook", "/assets/tf2/spellbook.png", "Spellbook"),
	item("duck", "/assets/tf2/duck-journal.png", "Duck Journal"),

	item("fireball", "/assets/renown/items/spell-fireball.webp", "Fireball"),
	item(
		"meteor",
		"/assets/renown/items/spell-meteor-shower.webp",
		"Meteor Shower"
	),
	item("bats", "/assets/renown/items/spell-bats.webp", "Bats"),
	item("renown", "/assets/renown/logo/rosette-round-128.png", "Renown"),
	...PASS_EMOTES.map(({ emote }) => emote),
];

const BY_NAME = new Map(CHAT_EMOTES.map((emote) => [emote.name, emote]));

/** The emote of a `:name:`, or undefined for a name that is not one. */
export function chatEmote(name: string): ChatEmote | undefined {
	return BY_NAME.get(name);
}

export function isChatEmote(name: string): boolean {
	return BY_NAME.has(name);
}

/** The names of the season pass emotes a merc's items give them. */
export function ownedPassEmotes(itemIds: Iterable<string>): string[] {
	const owned = new Set(itemIds);
	return PASS_EMOTES.filter((entry) =>
		entry.itemIds.some((id) => owned.has(id))
	).map(({ emote }) => emote.name);
}
