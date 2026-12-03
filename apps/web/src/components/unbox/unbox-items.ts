// What comes out of a crate: TF2's item qualities, the items and the crate
// as the unbox draws them, and which sound each card plays as it lands.

import type { ReactNode } from "react";

import type { SoundId } from "../sound";

export type UnboxQuality =
	| "normal"
	| "unique"
	| "genuine"
	| "haunted"
	| "strange"
	| "australium"
	| "unusual";

interface QualityLook {
	label: string;
	/** Higher is rarer: the best item in a crate sets the colour of the flash. */
	rank: number;
	/** A rare item gets the bigger moment. */
	rare: boolean;
	tone: string;
}

/** TF2's item quality colours, from the tokens in index.css. */
export const UNBOX_QUALITIES: Readonly<Record<UnboxQuality, QualityLook>> = {
	australium: {
		label: "Australium",
		rank: 5,
		rare: true,
		tone: "var(--rn-gold)",
	},
	genuine: { label: "Genuine", rank: 2, rare: false, tone: "var(--q-genuine)" },
	haunted: { label: "Haunted", rank: 3, rare: false, tone: "var(--q-haunted)" },
	normal: { label: "Normal", rank: 0, rare: false, tone: "var(--q-normal)" },
	strange: { label: "Strange", rank: 4, rare: true, tone: "var(--q-strange)" },
	unique: { label: "Unique", rank: 1, rare: false, tone: "var(--q-unique)" },
	unusual: { label: "Unusual", rank: 6, rare: true, tone: "var(--q-unusual)" },
};

export interface UnboxItem {
	/** Picture of the item, or `art` for one drawn in code. */
	art?: ReactNode;
	count?: number;
	image?: string;
	/** Unique among the items; the name is used when absent. */
	key?: string;
	name: string;
	/** A short line under the name, like TF2's "Level 1 Hat". */
	note?: string;
	quality: UnboxQuality;
	/** The word stamped above the name, when it is not the quality's own. */
	qualityLabel?: string;
	/** Force the bigger moment on or off; by default the quality decides. */
	rare?: boolean;
	/** The item's own sound for a common item (a token, a duck). */
	sound?: SoundId;
	/** The name's colour, when it is not the quality's own. */
	tone?: string;
}

export interface UnboxCrate {
	/** A picture of the closed crate. Without one it is drawn. */
	image?: string;
	/** Its name while it rattles: "Mann Co. Supply Crate". */
	label: string;
	/** A gift-wrapped crate has a ribbon and bow, not a padlock. */
	look?: "supply" | "gift";
	/** Under the stencil: "Series #0". */
	series?: string;
	/** Sprayed on the boards. */
	stencil?: string;
}

/** True when the item gets the bigger moment. */
export function isRare(item: UnboxItem): boolean {
	return item.rare ?? UNBOX_QUALITIES[item.quality].rare;
}

/** The colour of the item's name. */
export function toneOf(item: UnboxItem): string {
	return item.tone ?? UNBOX_QUALITIES[item.quality].tone;
}

/** The word stamped above the name. */
export function qualityWordOf(item: UnboxItem): string {
	return item.qualityLabel ?? UNBOX_QUALITIES[item.quality].label;
}

/** The rarest item: its quality colours the flash. */
export function bestOf(items: readonly UnboxItem[]): UnboxItem | undefined {
	let best: UnboxItem | undefined;
	for (const item of items) {
		const score = UNBOX_QUALITIES[item.quality].rank + (isRare(item) ? 10 : 0);
		const top = best
			? UNBOX_QUALITIES[best.quality].rank + (isRare(best) ? 10 : 0)
			: -1;
		if (score > top) {
			best = item;
		}
	}
	return best;
}

// ---------- Sounds ----------

/** The unbox's own sounds, in sound.ts with the rest. */
export type UnboxSound = Extract<
	SoundId,
	"crate-shake" | "crate-open" | "unbox-reveal" | "unbox-rare" | "unbox-unusual"
>;

/** What a card plays as it lands. */
export function cardSound(item: UnboxItem): SoundId {
	if (item.quality === "unusual" && isRare(item)) {
		return "unbox-unusual";
	}
	if (isRare(item)) {
		return "unbox-rare";
	}
	return item.sound ?? "unbox-reveal";
}
