// The art of the two background slots: "lobby" (the scene behind the squad
// on the home lobby) and "loading" (the screen while the site loads and
// while TF2 opens for a match). One entry per asset key; the Mann Co.
// Catalog's rows for these slots name the same keys.
//
// Every picture here is TF2's own (owner, 1 Dec 2026: no generated
// paintings, they read as AI at a glance): the photograph of the mission's
// map, the views of each map (map-backgrounds.ts), and the backgrounds of
// TF2's own main menu, one per update, from the TF2 Wiki.
//
// Money rule: art made from Valve's TF2 files is "tf2" and is only ever
// earned or bought with metal. Art made for Renown would be "original"; only
// that may ever carry a real price, and there is none today. No markup here,
// so the list can be tested on its own.
//
// Map backgrounds (owner, 1 Dec 2026): each map has a pool of views
// (map-backgrounds.ts), and every different mission a merc clears on a map
// unlocks its next view, until the pool runs out.

import { MAP_BACKGROUND_ART } from "./map-backgrounds";

export type ArtSlot = "lobby" | "loading";
export type ArtOrigin = "original" | "tf2";

export interface BackgroundArt {
	/** Which part of the painting stays in view when the frame crops it. */
	focus: string;
	/** The picture. Null follows the mission on the order sheet: its map's
	 * photograph. */
	image: string | null;
	key: string;
	/** What the art is, in one line, for the picker. */
	line: string;
	/** The map whose cleared missions unlock it ("map" art only). */
	map?: string;
	name: string;
	origin: ArtOrigin;
	slot: ArtSlot;
	/**
	 * How a merc gets it, as the catalog will say it. "free" is in every
	 * locker; "map" comes with `step` different cleared missions on its map.
	 * The others cannot be kept until the catalog sells or pays them.
	 */
	source: "free" | "map" | "metal" | "season" | "earned";
	/** The words under the name: "Season 1 pass", "Mann Co. Catalog". */
	sourceLabel: string;
	/** Its place in its map's pool, from 1 ("map" art only): it unlocks with
	 * that many different cleared missions on the map. */
	step?: number;
}

/** Different cleared missions per map (clearedMissionsByMap). */
export type MapClears = ReadonlyMap<string, number>;

/** The backgrounds of TF2's own main menu, one per update. */
const MENU = "/assets/tf2/menu";

/** A TF2 menu background, as an entry of either slot. */
function menuArt(
	slot: ArtSlot,
	file: string,
	name: string,
	line: string,
	source: BackgroundArt["source"],
	sourceLabel: string,
	focus = "50% 45%"
): BackgroundArt {
	return {
		focus,
		image: `${MENU}/${file}.webp`,
		key: `${slot}-menu-${file}`,
		line,
		name,
		origin: "tf2",
		slot,
		source,
		sourceLabel,
	};
}

const CATALOG = "Mann Co. Catalog";

export const BACKGROUND_ART: readonly BackgroundArt[] = [
	// ---------- Lobby ----------
	{
		focus: "50% 34%",
		image: null,
		key: "lobby-mission-site",
		line: "The real map of the mission on your order sheet, live in 3D. It changes with it.",
		name: "Mission Site",
		origin: "tf2",
		slot: "lobby",
		source: "free",
		sourceLabel: "Standard issue",
	},
	menuArt(
		"lobby",
		"mvm",
		"Mann vs. Machine",
		"TF2's main menu from the Mann vs. Machine update: a carrier on the ridge.",
		"free",
		"Standard issue",
		"50% 40%"
	),
	menuArt(
		"lobby",
		"2fort",
		"2Fort",
		"The main menu TF2 shipped with in 2007.",
		"metal",
		CATALOG
	),
	menuArt(
		"lobby",
		"gravel-pit",
		"Gravel Pit",
		"Points A, B and C, as TF2's main menu showed them.",
		"metal",
		CATALOG
	),
	menuArt(
		"lobby",
		"upward",
		"Upward",
		"The mining town on the cliff, from TF2's main menu.",
		"metal",
		CATALOG
	),
	menuArt(
		"lobby",
		"full-moon",
		"Full Moon",
		"TF2's main menu on a full moon night.",
		"metal",
		CATALOG,
		"50% 22%"
	),
	menuArt(
		"lobby",
		"invasion",
		"Invasion",
		"A saucer over 2Fort, from TF2's Invasion update.",
		"metal",
		CATALOG,
		"50% 55%"
	),
	menuArt(
		"lobby",
		"tough-break",
		"Tough Break",
		"The Badlands on a bad day, from TF2's Tough Break update.",
		"earned",
		"Earned: Tour of Duty",
		"50% 50%"
	),
	menuArt(
		"lobby",
		"smissmas-tree",
		"Smissmas Tree",
		"The tree from TF2's Smissmas main menu, presents and all.",
		"season",
		"Season 1 pass, free track",
		"50% 55%"
	),
	...MAP_BACKGROUND_ART,

	// ---------- Loading ----------
	{
		focus: "50% 40%",
		image: null,
		key: "loading-site-photo",
		line: "A photograph of the site you are about to defend.",
		name: "Site Photograph",
		origin: "tf2",
		slot: "loading",
		source: "free",
		sourceLabel: "Standard issue",
	},
	menuArt(
		"loading",
		"mvm",
		"Mann vs. Machine",
		"TF2's main menu from the Mann vs. Machine update: a carrier on the ridge.",
		"free",
		"Standard issue",
		"50% 40%"
	),
	menuArt(
		"loading",
		"end-of-the-line",
		"End of the Line",
		"Snow on the hill, from TF2's End of the Line update.",
		"metal",
		CATALOG
	),
	menuArt(
		"loading",
		"tough-break",
		"Tough Break",
		"The Badlands on a bad day, from TF2's Tough Break update.",
		"earned",
		"Earned: Tour of Duty",
		"50% 50%"
	),
	menuArt(
		"loading",
		"smissmas-snowfall",
		"Smissmas Snowfall",
		"Snow over the skyline, from TF2's Smissmas main menu.",
		"season",
		"Season 1 pass, free track",
		"50% 50%"
	),
];

/** What every locker has, and what a look with nothing chosen shows: the
 * site of the mission on the order sheet. */
export const DEFAULT_ART: Readonly<Record<ArtSlot, string>> = {
	loading: "loading-site-photo",
	lobby: "lobby-mission-site",
};

export function artOfSlot(slot: ArtSlot): readonly BackgroundArt[] {
	return BACKGROUND_ART.filter((art) => art.slot === slot);
}

/** The art for a key; an unknown key (an item retired from the catalog)
 * shows the slot's standard issue. */
export function findArt(
	slot: ArtSlot,
	key: string | null | undefined
): BackgroundArt {
	const list = artOfSlot(slot);
	return (
		list.find((art) => art.key === key) ??
		list.find((art) => art.key === DEFAULT_ART[slot]) ??
		(list[0] as BackgroundArt)
	);
}

/** How many missions a map background still needs, 0 once unlocked;
 * undefined for any other art. */
function missionsShort(
	art: BackgroundArt,
	clears: MapClears
): number | undefined {
	if (art.source !== "map" || !art.map || !art.step) {
		return undefined;
	}
	return Math.max(0, art.step - (clears.get(art.map) ?? 0));
}

/**
 * True for art a merc may keep equipped today: the standard issue, and a
 * map's background once the merc has cleared as many different missions on
 * that map as its place in the pool. The rest waits for the catalog to sell
 * or pay it.
 */
export function canKeepArt(art: BackgroundArt, clears: MapClears): boolean {
	return art.source === "free" || missionsShort(art, clears) === 0;
}

/**
 * True for art the picker lists: every art but map backgrounds, and of
 * those the unlocked ones and each map's next one. The rest of a pool stays
 * a surprise until the clear before it.
 */
export function isArtListed(art: BackgroundArt, clears: MapClears): boolean {
	const short = missionsShort(art, clears);
	return short === undefined || short <= 1;
}

/** Where a picture comes from, in the picker's words. */
export function artCredit(art: BackgroundArt): string {
	if (art.origin === "original") {
		return "Painted for Renown";
	}
	return art.image?.startsWith(`${MENU}/`) ? "TF2 main menu" : "TF2 site photo";
}

/** The picture an art shows: its own, or for the art that follows the
 * mission, that mission's map photograph. */
export function artImage(art: BackgroundArt, missionPhoto: string): string {
	return art.image ?? missionPhoto;
}
