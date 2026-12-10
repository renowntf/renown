// Every weapon a class can hold, in the merc's hands as /loadout builds him
// (titan.tf's outfitFor: the held slot's stand pose by the weapon's anim
// slot, bonemerged by bone name), with each palm measured to the nearest
// point of the weapon's surface (surface-gap.ts). A weapon whose nearer palm
// is far off floats off the hands. Node only: held-matrix.test.ts runs it on
// the real GLBs.

import { existsSync } from "node:fs";
import { join } from "node:path";

import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { type ClassCatalog, outfitFor } from "../tf-stage/catalog";
import type { StageItem } from "../tf-stage/dress";
import type { buildMerc } from "../tf-stage/merc-build";
import { dressMerc, type GripAssets, loadGlbFile } from "./grip";
import { HELD_SLOTS } from "./real-assets";
import { surfaceGrip } from "./surface-gap";

/** One weapon of one class, in one style, as the merc holds it. */
export interface HeldPair {
	cls: string;
	defindex: number;
	/** What the stage puts on for it: the weapon in his hands and the body
	 * groups it sets. */
	items: StageItem[];
	/** The held model. */
	model: string;
	name: string;
	/** The stand pose: its anim slot, else its slot. */
	pose: string;
	slot: string;
	style?: number;
}

/** A held pair measured: each palm to the weapon, cm (Infinity when the
 * weapon is not drawn). */
export interface HeldGap {
	left: number;
	pair: HeldPair;
	right: number;
}

/** "class defindex name (pose)" or with ", style s", for reports. */
export function heldLabel(pair: HeldPair): string {
	const style = pair.style === undefined ? "" : `, style ${pair.style}`;
	return `${pair.cls} ${pair.defindex} ${pair.name}${style} (${pair.pose})`;
}

/** The nearer palm's gap. */
export function nearerPalm(gap: HeldGap): number {
	return Math.min(gap.left, gap.right);
}

function pairOf(
	catalog: ClassCatalog,
	defindex: number,
	style?: number
): HeldPair | null {
	const pick = { defindex, ...(style === undefined ? {} : { style }) };
	const entry = catalog.items[String(defindex)];
	if (!entry) {
		return null;
	}
	const outfit = outfitFor(catalog, [pick], entry.s);
	if (outfit.held !== entry.s || outfit.pose === undefined) {
		return null;
	}
	const items = outfit.items.filter((item) => item.held || item.model === "");
	const model = items.find((item) => item.held)?.model;
	if (!model) {
		return null;
	}
	return {
		cls: catalog.class,
		defindex,
		items,
		model,
		name: entry.n,
		pose: outfit.pose,
		slot: entry.s,
		...(style === undefined ? {} : { style }),
	};
}

/** Every weapon of a class catalog he holds (held slots, not worn, with a
 * model of its own), and each style of it that changes the model. */
export function heldPairs(catalog: ClassCatalog): HeldPair[] {
	const pairs: HeldPair[] = [];
	for (const [id, entry] of Object.entries(catalog.items)) {
		if (
			!(HELD_SLOTS as readonly string[]).includes(entry.s) ||
			entry.w ||
			!entry.m
		) {
			continue;
		}
		const base = pairOf(catalog, Number(id));
		if (base) {
			pairs.push(base);
		}
		for (const [style, look] of Object.entries(entry.st ?? {})) {
			if (look.m && look.m !== entry.m) {
				const styled = pairOf(catalog, Number(id), Number(style));
				if (styled) {
					pairs.push(styled);
				}
			}
		}
	}
	return pairs;
}

/** Whether the held model's GLB is on disk. */
export function heldServed(assets: GripAssets, pair: HeldPair): boolean {
	return existsSync(join(assets.models, `${pair.model}.glb`));
}

/** Each pair built on the class model (loaded once) and measured. */
export async function measureHeld(
	build: typeof buildMerc,
	assets: GripAssets,
	cls: string,
	pairs: readonly HeldPair[]
): Promise<HeldGap[]> {
	const gltf: GLTF = await loadGlbFile(join(assets.classes, `${cls}.glb`));
	const gaps: HeldGap[] = [];
	for (const pair of pairs) {
		// biome-ignore lint/performance/noAwaitInLoops: one merc at a time
		const merc = await dressMerc(
			build,
			assets,
			cls,
			pair.items,
			pair.pose,
			gltf
		);
		gaps.push({ pair, ...surfaceGrip(merc.root) });
		merc.release();
	}
	return gaps;
}
