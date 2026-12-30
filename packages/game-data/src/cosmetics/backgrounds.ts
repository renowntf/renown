// The backgrounds of the site itself: the picture behind the squad on the
// home lobby ("lobby") and the picture while the site loads and while TF2
// opens for a match ("loading"). Each is a background of TF2's own main menu,
// one per update, from the TF2 Wiki. An id is the key of the same picture in
// the site's list (apps/web/src/components/lobby/lobby-art.ts).
//
// Never here: the standard issue every merc has, the map views that cleared
// missions unlock (lobby-backgrounds.ts), and the live 3D maps.

import { bars } from "./builders";
import type { CosmeticItem } from "./types";

/** As a map postcard (card.ts): one full picture on one place of the site. */
const BACKGROUND_PRICE_BARS = 18;

/** A menu background: file, name and blurb. */
type MenuRow = readonly [file: string, name: string, blurb: string];

const LOBBY_MENUS: readonly MenuRow[] = [
	["2fort", "2Fort", "The main menu TF2 shipped with in 2007."],
	[
		"gravel-pit",
		"Gravel Pit",
		"Points A, B and C, as TF2's main menu showed them.",
	],
	["upward", "Upward", "The mining town on the cliff, from TF2's main menu."],
	["full-moon", "Full Moon", "TF2's main menu on a full moon night."],
	["invasion", "Invasion", "A saucer over 2Fort, from TF2's Invasion update."],
	[
		"tough-break",
		"Tough Break",
		"The Badlands on a bad day, from TF2's Tough Break update.",
	],
	[
		"smissmas-tree",
		"Smissmas Tree",
		"The tree from TF2's Smissmas main menu, presents and all.",
	],
];

const LOADING_MENUS: readonly MenuRow[] = [
	[
		"end-of-the-line",
		"End of the Line",
		"Snow on the hill, from TF2's End of the Line update.",
	],
	[
		"tough-break",
		"Tough Break",
		"The Badlands on a bad day, from TF2's Tough Break update.",
	],
	[
		"smissmas-snowfall",
		"Smissmas Snowfall",
		"Snow over the skyline, from TF2's Smissmas main menu.",
	],
];

function menuItems(
	kind: "lobby" | "loading",
	rows: readonly MenuRow[]
): CosmeticItem[] {
	return rows.map(
		([file, name, blurb]): CosmeticItem => ({
			blurb,
			id: `${kind}-menu-${file}`,
			image: `/assets/tf2/menu/${file}.webp`,
			kind,
			name,
			quality: "unique",
			source: bars(BACKGROUND_PRICE_BARS),
		})
	);
}

export const backgrounds: CosmeticItem[] = [
	...menuItems("lobby", LOBBY_MENUS),
	...menuItems("loading", LOADING_MENUS),
];
