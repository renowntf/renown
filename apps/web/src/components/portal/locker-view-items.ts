// The Locker's words, filters and pure helpers: quality and slot names, the
// hat class filter, prices and the sample loadout for signed-out visitors.

import {
	type CosmeticItem,
	type CosmeticKind,
	type CosmeticLoadout,
	formatMetal,
} from "../cosmetics/types";
import { sentenceCase } from "@/lib/sentence-case";

/** One item, as a backpack slot calls it. */
export const KIND_ONE: Readonly<Record<CosmeticKind, string>> = {
	australium: "Australium weapon",
	backdrop: "Avatar background",
	banner: "Banner",
	frame: "Avatar frame",
	hat: "Hat",
	nameplate: "Nameplate",
	noisemaker: "Noisemaker",
	paint: "Paint can",
	pose: "Pose",
	profileEffect: "Profile effect",
	sheen: "Killstreak sheen",
	title: "Title",
	unusual: "Unusual effect",
};

export const HAT_CLASSES = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;
export type HatFilter = "all" | (typeof HAT_CLASSES)[number];

/** Kinds made for certain classes, so the backpack offers the class filter. */
export function hasClassFilter(kind: CosmeticKind): boolean {
	return kind === "hat" || kind === "australium";
}

export const TEAM_RED = "#b8383b";
export const TEAM_BLU = "#5885a2";

/** The colour behind an unusual's swatch, after the in-game particle. */
export const UNUSUAL_TINT: Readonly<Record<string, string>> = {
	"burning-flames": "#f07a2a",
	"circling-tf-logo": "#d9a441",
	"green-energy": "#62d65a",
	"purple-energy": "#9a62d6",
	"scorching-flames": "#46c7a6",
	sunbeams: "#f5d76e",
};

export const SAMPLE_BASE = { displayName: "Sample Merc", team: "red" } as const;

export function priceOf(item: CosmeticItem): number | null {
	return item.source.kind === "metal" ? item.source.scrap : null;
}

export function sourceLine(item: CosmeticItem): string {
	if (item.source.kind === "metal") {
		return `Mann Co. Catalog: ${formatMetal(item.source.scrap)}`;
	}
	if (item.source.kind === "earned") {
		return `Earned by: ${item.source.how}`;
	}
	return "Free for every merc";
}

/** For a sold item that play pays too: how to get it without metal. */
export function alsoEarnedLine(item: CosmeticItem): string | null {
	return item.alsoEarned ? `Or earn it: ${item.alsoEarned.how}` : null;
}

export function wornBy(item: CosmeticItem): string {
	const classes = item.classes ?? [];
	if (classes.length === 0 || classes.length >= HAT_CLASSES.length) {
		return "All classes";
	}
	return classes.map((entry) => sentenceCase(entry.toLowerCase())).join(", ");
}

export function fitsClass(item: CosmeticItem, filter: HatFilter): boolean {
	if (filter === "all") {
		return true;
	}
	const classes = (item.classes ?? []).map((entry) => entry.toLowerCase());
	return classes.length === 0 || classes.includes(filter);
}

/** A sample loadout for signed-out visitors: one catalog item per slot. */
export function sampleLoadout(
	catalog: readonly CosmeticItem[]
): CosmeticLoadout {
	const loadout: CosmeticLoadout = {};
	for (const kind of [
		"paint",
		"title",
		"hat",
		"frame",
		"backdrop",
		"nameplate",
	] as const) {
		const item =
			catalog.find(
				(entry) => entry.kind === kind && entry.source.kind === "metal"
			) ?? catalog.find((entry) => entry.kind === kind);
		if (item) {
			loadout[kind] = item.id;
		}
	}
	return loadout;
}
