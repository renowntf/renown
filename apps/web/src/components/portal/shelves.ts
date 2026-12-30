// The shelves the Store and the Loadout share: one flat row of categories in
// the same order on both, so a hat is always under Hats. The Store sells
// what is on a shelf; the Loadout is where you wear it. No markup here.
//
//   On your merc     Hats, Paint, Unusuals, Taunts, Poses, Noisemakers
//   On your weapons  Spells, Australiums, Sheens
//   On your card     Titles, Frames, Nameplates, Banners, Backgrounds,
//                    Pictures (the Loadout only: they are free),
//                    Profile effects
//   On the site      Lobby backgrounds, Loading screens (the Loadout shows
//                    both on one page, lobby/lobby-looks.tsx)
//
// A shelf's id is its address's hash: /mann-co#hat, /loadout#taunts.

import { COSMETIC_KINDS, type CosmeticKind } from "../cosmetics/types";

export type ShelfId = CosmeticKind | "taunts" | "spells";

export type ShelfGroup = "merc" | "weapons" | "card" | "site";

export interface Shelf {
	group: ShelfGroup;
	id: ShelfId;
	label: string;
	/** False for what is only ever earned (unusual effects), free (pictures)
	 * or has no sound yet (noisemakers): the Store has no shelf for it. */
	sold: boolean;
}

export const SHELVES: readonly Shelf[] = [
	{ group: "merc", id: "hat", label: "Hats", sold: true },
	{ group: "merc", id: "paint", label: "Paint", sold: true },
	{ group: "merc", id: "unusual", label: "Unusuals", sold: false },
	{ group: "merc", id: "taunts", label: "Taunts", sold: true },
	{ group: "merc", id: "pose", label: "Poses", sold: true },
	{ group: "merc", id: "noisemaker", label: "Noisemakers", sold: false },
	{ group: "weapons", id: "spells", label: "Spells", sold: true },
	{ group: "weapons", id: "australium", label: "Australiums", sold: true },
	{ group: "weapons", id: "sheen", label: "Sheens", sold: true },
	{ group: "card", id: "title", label: "Titles", sold: true },
	{ group: "card", id: "frame", label: "Frames", sold: true },
	{ group: "card", id: "nameplate", label: "Nameplates", sold: true },
	{ group: "card", id: "banner", label: "Banners", sold: true },
	{ group: "card", id: "backdrop", label: "Backgrounds", sold: true },
	{ group: "card", id: "avatar", label: "Pictures", sold: false },
	{ group: "card", id: "profileEffect", label: "Profile effects", sold: true },
	{ group: "site", id: "lobby", label: "Lobby backgrounds", sold: true },
	{ group: "site", id: "loading", label: "Loading screens", sold: true },
];

export function isShelfId(value: unknown): value is ShelfId {
	return SHELVES.some((shelf) => shelf.id === value);
}

export function isKindShelf(id: ShelfId): id is CosmeticKind {
	return (COSMETIC_KINDS as readonly string[]).includes(id);
}

export function shelfOf(id: ShelfId): Shelf {
	return SHELVES.find((shelf) => shelf.id === id) ?? (SHELVES[0] as Shelf);
}

const HASH_MARK = /^#/;

/** The shelf an address's hash names. Old Store addresses still land:
 * #cosmetics-hat is the Hats shelf, #cosmetics the first one. */
export function shelfOfHash(hash: string): ShelfId | "cosmetics" | null {
	const value = hash.replace(HASH_MARK, "");
	if (value.startsWith("cosmetics-")) {
		const kind = value.slice("cosmetics-".length);
		return isShelfId(kind) ? kind : "cosmetics";
	}
	if (value === "cosmetics") {
		return "cosmetics";
	}
	return isShelfId(value) ? value : null;
}
