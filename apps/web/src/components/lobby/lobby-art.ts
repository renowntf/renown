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
// Catalog art (audit of 7 Dec 2026, the R-03 rule): a background that is not
// standard issue or a map view shows in the picker only while the Mann Co.
// Catalog (GET /api/renown/cosmetics) lists its key, and says what the Catalog
// says about it: no line promises art the Catalog does not have. A merc buys
// it in the Store for Australium bars (game-data cosmetics/backgrounds.ts).
//
// Money rule: art made from Valve's TF2 files is "tf2" and is only ever
// earned or bought with Australium bars. Art made for Renown would be
// "original"; only that may ever carry a real price, and there is none today.
// No markup here, so the list can be tested on its own.
//
// Map backgrounds (owner, 1 Dec 2026): each map has a pool of views
// (map-backgrounds.ts), and every different mission a merc clears on a map
// unlocks its next view, until the pool runs out.

import { formatBars } from "@renown/game-data";

import type { CosmeticSource } from "../cosmetics/types";
import { MAP_BACKGROUND_ART } from "./map-backgrounds";

export type ArtSlot = "lobby" | "loading";
export type ArtOrigin = "original" | "tf2";

export interface BackgroundArt {
	/** Which part of the painting stays in view when the frame crops it. */
	focus: string;
	/** The picture. Null follows the mission on the order sheet: its map's
	 * photograph, or with `menu` the season's TF2 main menu (menuBackdrop). */
	image: string | null;
	key: string;
	/** What the art is, in one line, for the picker. */
	line: string;
	/** The map whose cleared missions unlock it ("map" art only). */
	map?: string;
	/** Follows the season instead of the mission: TF2's main menu of the
	 * day (menuBackdrop). */
	menu?: true;
	name: string;
	origin: ArtOrigin;
	slot: ArtSlot;
	/**
	 * How a merc gets it. "free" is in every locker; "map" comes with `step`
	 * different cleared missions on its map; "catalog" is listed only while
	 * the Catalog lists its key, and is kept by the merc who bought it.
	 */
	source: "free" | "map" | "catalog";
	/** The words under the name for free and map art ("Standard issue",
	 * "Clear a mission on Mannworks"); catalog art takes the Catalog's. */
	sourceLabel: string;
	/** Its place in its map's pool, from 1 ("map" art only): it unlocks with
	 * that many different cleared missions on the map. */
	step?: number;
}

/** Different cleared missions per map (clearedMissionsByMap). */
export type MapClears = ReadonlyMap<string, number>;

/** How the Catalog says each entry is had, by item id. */
export type ArtSources = ReadonlyMap<string, CosmeticSource>;

/** The backgrounds of TF2's own main menu, one per update. */
const MENU = "/assets/tf2/menu";
const CATALOG = "Mann Co. Catalog";
const STANDARD = "Standard issue";
const NO_OWNED: ReadonlySet<string> = new Set();

/**
 * TF2's main menu of the day, for the screens that wait on something: the
 * Smissmas tree from 1 December to 7 January, as TF2 shows it, and Tough
 * Break the rest of the year. Both are sharp paintings; the map photographs
 * they replace are small pictures blown up to the screen, a blur while the
 * 3D map loads (owner, 11 Dec 2026). UTC, so the server's page and the
 * browser's pick the same file.
 */
export function menuBackdrop(date: Date = new Date()): string {
	const month = date.getUTCMonth();
	const smissmas = month === 11 || (month === 0 && date.getUTCDate() <= 7);
	return `${MENU}/${smissmas ? "smissmas-tree" : "tough-break"}.webp`;
}

/** A TF2 menu background, as an entry of either slot. */
function menuArt(
	slot: ArtSlot,
	file: string,
	name: string,
	line: string,
	focus = "50% 45%",
	source: BackgroundArt["source"] = "catalog",
	sourceLabel = CATALOG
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
		sourceLabel: STANDARD,
	},
	menuArt(
		"lobby",
		"mvm",
		"Mann vs. Machine",
		"TF2's main menu from the Mann vs. Machine update: a carrier on the ridge.",
		"50% 40%",
		"free",
		STANDARD
	),
	menuArt("lobby", "2fort", "2Fort", "The main menu TF2 shipped with in 2007."),
	menuArt(
		"lobby",
		"gravel-pit",
		"Gravel Pit",
		"Points A, B and C, as TF2's main menu showed them."
	),
	menuArt(
		"lobby",
		"upward",
		"Upward",
		"The mining town on the cliff, from TF2's main menu."
	),
	menuArt(
		"lobby",
		"full-moon",
		"Full Moon",
		"TF2's main menu on a full moon night.",
		"50% 22%"
	),
	menuArt(
		"lobby",
		"invasion",
		"Invasion",
		"A saucer over 2Fort, from TF2's Invasion update.",
		"50% 55%"
	),
	menuArt(
		"lobby",
		"tough-break",
		"Tough Break",
		"The Badlands on a bad day, from TF2's Tough Break update.",
		"50% 50%"
	),
	menuArt(
		"lobby",
		"smissmas-tree",
		"Smissmas Tree",
		"The tree from TF2's Smissmas main menu, presents and all.",
		"50% 55%"
	),
	...MAP_BACKGROUND_ART,

	// ---------- Loading ----------
	{
		focus: "50% 50%",
		image: null,
		key: "loading-main-menu",
		line: "TF2's main menu of the season: the Smissmas tree in December, Tough Break the rest of the year.",
		menu: true,
		name: "Main Menu",
		origin: "tf2",
		slot: "loading",
		source: "free",
		sourceLabel: STANDARD,
	},
	{
		focus: "50% 40%",
		image: null,
		key: "loading-site-photo",
		line: "A photograph of the site you are about to defend.",
		name: "Site Photograph",
		origin: "tf2",
		slot: "loading",
		source: "free",
		sourceLabel: STANDARD,
	},
	menuArt(
		"loading",
		"mvm",
		"Mann vs. Machine",
		"TF2's main menu from the Mann vs. Machine update: a carrier on the ridge.",
		"50% 40%",
		"free",
		STANDARD
	),
	menuArt(
		"loading",
		"end-of-the-line",
		"End of the Line",
		"Snow on the hill, from TF2's End of the Line update."
	),
	menuArt(
		"loading",
		"tough-break",
		"Tough Break",
		"The Badlands on a bad day, from TF2's Tough Break update.",
		"50% 50%"
	),
	menuArt(
		"loading",
		"smissmas-snowfall",
		"Smissmas Snowfall",
		"Snow over the skyline, from TF2's Smissmas main menu.",
		"50% 50%"
	),
];

/** What every locker has, and what a look with nothing chosen shows: the
 * site of the mission on the order sheet behind the lobby, and TF2's main
 * menu on the loading screen (a map photograph there was only a blur). */
export const DEFAULT_ART: Readonly<Record<ArtSlot, string>> = {
	loading: "loading-main-menu",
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
 * True for art a merc may keep equipped today: the standard issue, a map's
 * background once the merc has cleared as many different missions on that map
 * as its place in the pool, and catalog art the merc owns (`owned` holds the
 * Catalog item ids of their backpack).
 */
export function canKeepArt(
	art: BackgroundArt,
	clears: MapClears,
	owned: ReadonlySet<string> = NO_OWNED
): boolean {
	if (art.source === "catalog") {
		return owned.has(art.key);
	}
	return art.source === "free" || missionsShort(art, clears) === 0;
}

/**
 * True for art the picker lists: the standard issue; of the map backgrounds
 * the unlocked ones and each map's next one (the rest of a pool stays a
 * surprise until the clear before it); catalog art only while the Catalog
 * lists its key.
 */
export function isArtListed(
	art: BackgroundArt,
	clears: MapClears,
	sources: ArtSources
): boolean {
	if (art.source === "catalog") {
		return sources.has(art.key);
	}
	const short = missionsShort(art, clears);
	return short === undefined || short <= 1;
}

/** How a merc gets an art, in the picker's words: free and map art say their
 * own, catalog art what the Catalog says (its price in bars, or how it is
 * earned). */
export function artSourceLabel(
	art: BackgroundArt,
	sources: ArtSources
): string {
	if (art.source !== "catalog") {
		return art.sourceLabel;
	}
	const source = sources.get(art.key);
	if (source?.kind === "bars") {
		return `${formatBars(source.bars)}, ${CATALOG}`;
	}
	if (source?.kind === "earned") {
		return source.how;
	}
	return CATALOG;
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
	return art.image ?? (art.menu ? menuBackdrop() : missionPhoto);
}
