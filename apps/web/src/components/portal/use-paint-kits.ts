"use client";

// TF2's war paints (the game calls them paint kits), for the name of a
// decorated weapon: "Night Owl Sniper Rifle (Field-Tested)". The names come
// from the game's own files (tools/tf-items/paintkits.ts writes the
// catalog's paintkits.json); nothing here names a war paint itself.

import type { TfWornItem } from "@renown/game-data";
import { useEffect, useState } from "react";

import { TF_ASSET_URL } from "@/lib/tf-stage-renown/catalog";

export interface PaintKits {
	/** The war paint of each older decorated weapon (items 15000 to 15158),
	 * which is its own item and so carries no war paint number. */
	legacy: Record<string, number>;
	/** TF2's name for each war paint, by its number. */
	names: Record<string, string>;
}

const NO_KITS: PaintKits = { legacy: {}, names: {} };

function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object"
		? (value as Record<string, unknown>)
		: {};
}

/** Reads paintkits.json; anything that is not a name or a number is left out. */
export function parsePaintKits(value: unknown): PaintKits {
	const root = record(value);
	const kits: PaintKits = { legacy: {}, names: {} };
	for (const [id, name] of Object.entries(record(root.names))) {
		if (typeof name === "string" && name.trim()) {
			kits.names[id] = name;
		}
	}
	for (const [defindex, kit] of Object.entries(record(root.legacy))) {
		if (typeof kit === "number" && Number.isInteger(kit) && kit >= 0) {
			kits.legacy[defindex] = kit;
		}
	}
	return kits;
}

/**
 * The war paint on a weapon, in TF2's words, or undefined when it has none
 * or the catalog has no name for it. Never a made-up name.
 */
export function warPaintName(
	item: TfWornItem,
	kits: PaintKits | undefined
): string | undefined {
	if (!kits) {
		return;
	}
	const kit = item.warPaint ?? kits.legacy[String(item.defindex)];
	return kit === undefined ? undefined : kits.names[String(kit)];
}

let paintKits: Promise<PaintKits> | null = null;

/** The war paint names, fetched once; empty until they are in. */
export function usePaintKits(): PaintKits {
	const [kits, setKits] = useState<PaintKits>(NO_KITS);
	useEffect(() => {
		let live = true;
		paintKits ??= fetch(`${TF_ASSET_URL}/paintkits.json`)
			.then(async (answer) =>
				answer.ok ? parsePaintKits(await answer.json()) : NO_KITS
			)
			.catch(() => {
				paintKits = null;
				return NO_KITS;
			});
		paintKits.then((value) => live && setKits(value));
		return () => {
			live = false;
		};
	}, []);
	return kits;
}
