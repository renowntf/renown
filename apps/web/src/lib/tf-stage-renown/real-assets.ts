// The real TF2 files Renown serves from public/ (class GLBs, item GLBs,
// catalogs and stand poses), read from disk for the checks that build mercs
// outside the browser. Node only.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Stances } from "../tf-stage/stance";
import type { ClassCatalog } from "./catalog";
import type { GripAssets } from "./grip";

export const RENOWN_PUBLIC = fileURLToPath(
	new URL("../../../public/assets/renown", import.meta.url)
);

export const RENOWN_ASSETS: GripAssets = {
	classes: join(RENOWN_PUBLIC, "models"),
	models: join(RENOWN_PUBLIC, "tf/models"),
	stances: join(RENOWN_PUBLIC, "stances"),
};

/** Loading and posing the real GLBs: generous, for a busy test machine. */
export const GLB_TIMEOUT = 30_000;

export const CLASS_IDS = [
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

export function catalogOf(cls: string): ClassCatalog {
	return JSON.parse(
		readFileSync(join(RENOWN_PUBLIC, `tf/items-${cls}.json`), "utf8")
	) as ClassCatalog;
}

export function stancesOf(cls: string): Stances {
	return JSON.parse(
		readFileSync(join(RENOWN_ASSETS.stances, `${cls}.json`), "utf8")
	) as Stances;
}

/** The weapons a merc can hold: primary, secondary and melee. */
export const HELD_SLOTS = ["primary", "secondary", "melee"] as const;

/**
 * Held weapons whose TF2 stand pose (their anim slot, else their slot) the
 * class's poses lack, as "defindex name: pose". A weapon with no model of its
 * own (a slot token) puts nothing in his hands and is left out.
 */
export function posesMissing(
	catalog: ClassCatalog,
	stances: Stances
): string[] {
	return Object.entries(catalog.items)
		.filter(
			([, entry]) =>
				(HELD_SLOTS as readonly string[]).includes(entry.s) &&
				!entry.w &&
				entry.m
		)
		.filter(([, entry]) => !Object.hasOwn(stances, entry.a ?? entry.s))
		.map(
			([defindex, entry]) => `${defindex} ${entry.n}: ${entry.a ?? entry.s}`
		);
}
