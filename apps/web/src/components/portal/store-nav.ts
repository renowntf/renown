// The Store's sections, and moving to one (or to the Locker) from anywhere
// in the portal. Everything you can buy is in the Store, one section per
// thing: taunts, cosmetics, weapon spells, and Mann Co.'s money shelf. The
// Locker and the lobby's taunt panel are where you wear what you own; they
// send you here to buy.
//
// A section is the address's hash (/mann-co#taunts, /mann-co#cosmetics-hat).
// The portal is one component (use-portal-nav.ts), so moving is an event it
// listens for rather than a Next.js navigation.

import type { CosmeticKind } from "../cosmetics/types";

export const STORE_SECTIONS = [
	"taunts",
	"cosmetics",
	"spells",
	"mann-co",
] as const;

export type StoreSection = (typeof STORE_SECTIONS)[number];

/**
 * The sections on the Store's tab bar: Taunts only while the Catalog lists
 * a taunt, Mann Co. only while the server lists something on sale. The
 * cosmetics and the weapon spells are always there.
 */
export function storeSections(show: {
	shelf: boolean;
	taunts: boolean;
}): StoreSection[] {
	return STORE_SECTIONS.filter(
		(section) =>
			(section !== "taunts" || show.taunts) &&
			(section !== "mann-co" || show.shelf)
	);
}

/** The event use-portal-nav.ts answers: open the screen at this address. */
export const PORTAL_GO_EVENT = "renown:go";

export interface StorePlace {
	/** A cosmetic kind to open on, for the cosmetics section. */
	kind: string | null;
	section: StoreSection | null;
}

const HASH_MARK = /^#/;

/** The section (and cosmetic kind) a hash names, or nulls. */
export function storePlace(hash: string): StorePlace {
	const value = hash.replace(HASH_MARK, "");
	for (const section of STORE_SECTIONS) {
		if (value === section) {
			return { kind: null, section };
		}
		if (value.startsWith(`${section}-`)) {
			return { kind: value.slice(section.length + 1) || null, section };
		}
	}
	return { kind: null, section: null };
}

export function storeHref(section: StoreSection, kind?: CosmeticKind): string {
	return `/mann-co#${section}${kind ? `-${kind}` : ""}`;
}

/** Opens a portal address: a Store section, the Locker on an item. */
export function goTo(href: string) {
	window.dispatchEvent(new CustomEvent(PORTAL_GO_EVENT, { detail: href }));
}

export function openStore(section: StoreSection, kind?: CosmeticKind) {
	goTo(storeHref(section, kind));
}

/** The Locker, with an item picked when one is given. */
export function openLocker(itemId?: string) {
	goTo(itemId ? `/locker?item=${encodeURIComponent(itemId)}` : "/locker");
}
