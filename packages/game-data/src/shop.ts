// The store's offers. Nothing sold changes combat.

import { DEFAULT_SEASON_PARTS } from "./season-config";

/** The season the season pass is for, from the season config. */
const SEASON = DEFAULT_SEASON_PARTS.season;

interface ShopItemBase {
	badge: string;
	description: string;
	id: string;
	name: string;
	price: string;
	slug: string;
}

export type ShopItem =
	| (ShopItemBase & { kind: "subscription" | "season-pass" | "cosmetic" })
	| (ShopItemBase & { kind: "australium"; bars: number });

/**
 * The offers that are on sale. An offer goes on this list only when its Polar
 * product exists and the game hands over what was paid for. None does yet, so
 * the store sells nothing: a shelf of things nobody can receive is not shown.
 */
export const SHOP_ITEMS_ON_SALE: ReadonlySet<string> = new Set();

/**
 * Every offer Renown plans to sell. See `SHOP_ITEMS_ON_SALE` for what is sold.
 * Killstreak sheens are TF2's own effect, so they are never here: they are in
 * the Mann Co. Catalog for metal and paid by play (cosmetics/weapons.ts).
 */
export const SHOP_ITEMS: readonly ShopItem[] = [
	{
		badge: "BEST VALUE",
		description:
			"Six extra season contract slots, a monthly title, and a cosmetic premium track. No combat power.",
		id: "renown-pass",
		kind: "subscription",
		name: "Renown Pass",
		price: "$9 / month",
		slug: "renown-pass",
	},
	{
		badge: SEASON.toUpperCase(),
		description: `Cosmetic track for ${SEASON}: titles, badges, banners, trails, auras, and sheens. No tokens or combat upgrades.`,
		id: "season-pass-0",
		kind: "season-pass",
		name: `${SEASON} pass`,
		price: "$9.99 / season",
		slug: "season-pass-0",
	},
	{
		badge: "200 BARS",
		bars: 200,
		description: "A small stack of premium shop currency.",
		id: "australium-starter",
		kind: "australium",
		name: "Starter bars",
		price: "$1.99",
		slug: "australium-starter",
	},
	{
		badge: "600 BARS",
		bars: 600,
		description: "More Australium Bars for less per bar.",
		id: "australium-crate",
		kind: "australium",
		name: "Crate of bars",
		price: "$4.99",
		slug: "australium-crate",
	},
	{
		badge: "1,500 BARS",
		bars: 1500,
		description: "The best premium rate for the shop rotation.",
		id: "australium-vault",
		kind: "australium",
		name: "Vault reserve",
		price: "$9.99",
		slug: "australium-vault",
	},
	{
		badge: "COSMETIC",
		description:
			"A cosmetic red-orange exhaust trail for your merc silhouette.",
		id: "trail-afterburner",
		kind: "cosmetic",
		name: "Afterburner trail",
		price: "$3.99",
		slug: "trail-afterburner",
	},
	{
		badge: "COSMETIC",
		description: "A cosmetic profile banner in the Foundry theme.",
		id: "banner-copperline",
		kind: "cosmetic",
		name: "Copperline banner",
		price: "$2.99",
		slug: "banner-copperline",
	},
	{
		badge: "COSMETIC",
		description: "A cosmetic ring for profile and in-game presentation.",
		id: "aura-signal",
		kind: "cosmetic",
		name: "Signal aura",
		price: "$4.99",
		slug: "aura-signal",
	},
];
