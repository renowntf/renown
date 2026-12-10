// What a buy tells the receipt, the receipt's timeline, and amounts in words.
//
// Money rule: nothing made from Valve's TF2 art is sold for real money. Those
// things are paid with earned Australium bars (or credits, or Spell Shards),
// so a receipt never shows dollars, and this module has no way to.

import { formatNumber } from "../portal/shared";
import { isSoundId, playSound, type SoundId } from "../sound";

/** What it was paid with. All of it is earned in play, never bought. */
export type PurchaseCurrency = "bars" | "credits" | "shards";

export interface PurchaseFxOptions {
	/** The balance after the buy, in the same unit as the price. */
	balance?: number | null;
	currency: PurchaseCurrency;
	/** One short line under the name: "On your primary weapon". */
	detail?: string;
	/** The button that was pressed. Left out, the last button pressed on the
	 * page is used, which is nearly always the right one. */
	from?: Element | null;
	/** The item's icon. Without one the slip shows a plain mark and nothing
	 * flies. */
	image?: string | null;
	/** The item's name, as the store shows it. */
	item: string;
	/** What was paid, a whole number in its currency. */
	price: number;
	quantity?: number;
	/** Where the icon flies: the backpack (Items) or the loadout. */
	target?: "backpack" | "loadout";
}

// ---------- Timeline (ms from the server's yes) ----------

export const TIMES = {
	/** ...and takes this long to reach the backpack. */
	flight: 640,
	/** The icon leaves the slip... */
	fly: 1550,
	gone: 3460,
	impact: 150,
	/** The slip falls away, and is gone at GONE. */
	out: 3100,
	/** The stamp comes down; it lands IMPACT later. */
	stamp: 1000,
	/** The slip has fed out and tears off. */
	tear: 780,
} as const;

/** With less motion: no feed, no flight, no jolt. */
export const CALM_TIMES = {
	flight: 0,
	fly: 600,
	gone: 2860,
	impact: 0,
	out: 2600,
	stamp: 260,
	tear: 0,
} as const;

export type Phase = "feed" | "torn" | "stamp" | "fly" | "out";

/** Plays a sound by name, or the stand-in when the name is not (yet) in the
 * site's sound list. */
export function sfx(id: string, fallback: SoundId, volume?: number) {
	playSound(isSoundId(id) ? id : fallback, { volume });
}

/**
 * An amount in words: "900 shards", "1,200 credits", or `unit` in place of
 * the currency's word. Bars are never words: they show as BarAmount.
 */
export function formatAmount(
	amount: number,
	currency: Exclude<PurchaseCurrency, "bars">,
	unit: string = currency
): string {
	return `${formatNumber(Math.max(0, Math.round(amount)))} ${unit}`;
}
