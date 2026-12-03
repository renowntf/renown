// Chat emotes: `:name:` in a line shows a small TF2-style icon the site
// already has (class emblems, robots, bosses, items). Free for everyone,
// never sold, and no new art. The picker shows them by group, in this order.

export type ChatEmoteGroup = "classes" | "robots" | "bosses" | "items";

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
	robot("tank", "tank", "Tank"),
	robot("buster", "sentry_buster", "Sentry Buster"),
	robot("giant", "heavy_giant", "Giant Heavy"),
	robot("deflector", "heavy_deflector", "Deflector Heavy"),
	robot("uber", "medic_uber", "Uber Medic"),
	robot("crits", "soldier_crit", "Crit Soldier"),
	robot("samurai", "demoknight_samurai", "Samurai Demo"),
	robot("blimp", "special_blimp", "Blimp"),
	robot("teleporter", "teleporter", "Teleporter"),
	boss("horsemann", "horsemann", "Horseless Headless Horsemann"),
	boss("monoculus", "monoculus", "Monoculus"),
	boss("merasmus", "merasmus", "Merasmus"),
	boss("skeleton", "skeleton_king", "Skeleton King"),
	item("credits", "/assets/tf2/mvm-credits-large.png", "Credits"),
	item("australium", "/assets/tf2/australium-bar.png", "Australium"),
	item("spellbook", "/assets/tf2/spellbook.png", "Spellbook"),
	item("duck", "/assets/tf2/duck-journal.png", "Duck Journal"),
	item("shard", "/assets/renown/items/spell-shard.webp", "Spell Shard"),
	item("fireball", "/assets/renown/items/spell-fireball.webp", "Fireball"),
	item(
		"meteor",
		"/assets/renown/items/spell-meteor-shower.webp",
		"Meteor Shower"
	),
	item("bats", "/assets/renown/items/spell-bats.webp", "Bats"),
	item("renown", "/assets/renown/logo/renown-face-64.png", "Renown"),
];

const BY_NAME = new Map(CHAT_EMOTES.map((emote) => [emote.name, emote]));

/** The emote of a `:name:`, or undefined for a name that is not one. */
export function chatEmote(name: string): ChatEmote | undefined {
	return BY_NAME.get(name);
}

export function isChatEmote(name: string): boolean {
	return BY_NAME.has(name);
}
