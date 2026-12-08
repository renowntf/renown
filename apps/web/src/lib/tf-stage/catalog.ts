// The TF2 item catalog per class (Renown's tools/tf-items.ts writes it) and
// the step from picked items, by definition index, to what the stage puts
// on. Optional: the stage itself only needs model paths.

import type { ItemPick } from "@hype/tf-equipped";

import { catalogUrl, fetchJsonOnce } from "./assets";
import { HELD_ORDER } from "./classes";
import type { StageItem } from "./dress";

/** One catalog entry, as Renown's tools/tf-items.ts writes it. */
export interface CatalogEntry {
	/** The stand pose TF2 holds the weapon in (items_game's anim_slot), when
	 * it is not its slot (`s`). The Demoman's Grenade Launcher stands in
	 * "secondary", Bonk! in "item1". */
	a?: string;
	/** Body groups this item sets on the class model: { hat: 1 }. */
	b?: Record<string, number>;
	/** Backpack icon, under materials/ and without .vtf. */
	i?: string;
	/** Model, under models/ and without .mdl. */
	m?: string;
	/** Name, as TF2 shows it. */
	n: string;
	/** primary, secondary, melee, pda, pda2, building, or cosmetic. */
	s: string;
	/** Styles that change the model or hide more. */
	st?: Record<string, { m?: string; b?: Record<string, number> }>;
	/** A weapon worn rather than held: boots, shields, backpacks. */
	w?: 1;
	/** A second model that comes with it (a sheath, a quiver, a banner's
	 * backpack): items_game's extra_wearable. */
	x?: string;
}

export interface ClassCatalog {
	class: string;
	items: Record<string, CatalogEntry>;
	/** Stock weapon definition index per slot. */
	stock: Partial<Record<string, number>>;
	v: number;
}

export function fetchCatalog(base: string, cls: string): Promise<ClassCatalog> {
	return fetchJsonOnce<ClassCatalog>(catalogUrl(base, cls));
}

/** The catalog entry of a definition index. */
export function catalogItem(
	catalog: ClassCatalog,
	defindex: number
): CatalogEntry | undefined {
	return catalog.items[String(defindex)];
}

/** The entry with its style laid over. */
export function entryFor(
	catalog: ClassCatalog,
	pick: ItemPick
): CatalogEntry | undefined {
	const entry = catalogItem(catalog, pick.defindex);
	if (!entry) {
		return;
	}
	const style = pick.style === undefined ? undefined : entry.st?.[pick.style];
	if (!style) {
		return entry;
	}
	return { ...entry, b: { ...entry.b, ...style.b }, m: style.m ?? entry.m };
}

/** The body groups an entry sets (choices above 0). */
function setGroups(entry: CatalogEntry): Record<string, number> {
	return Object.fromEntries(
		Object.entries(entry.b ?? {}).filter(([, value]) => value > 0)
	);
}

/** The stage items of one entry. `held` marks its own model as the weapon
 * in the merc's hands; a second model (a sheath, a quiver) is worn, once:
 * a wearable whose extra_wearable is its own model (the Razorback) is one
 * model on the body. */
export function toItems(
	entry: CatalogEntry,
	paint?: number,
	held = false
): StageItem[] {
	const bodygroups = setGroups(entry);
	const out: StageItem[] = [];
	if (entry.m) {
		out.push({ bodygroups, model: entry.m, paint, ...(held && { held }) });
	}
	if (entry.x && entry.x !== entry.m) {
		out.push({ bodygroups, model: entry.x, paint });
	}
	if (out.length === 0) {
		// No model of its own, but it may still change the body.
		out.push({ bodygroups, model: "" });
	}
	return out;
}

/** Body groups a weapon left in the pack still sets: TF2 draws the
 * Gunslinger as the Engineer's right arm whatever he holds. Every other
 * group a weapon sets (boxing gloves hide the hands) shows only while it is
 * in his hands. */
const PACKED_GROUPS: readonly string[] = ["rightarm"];

/** What a weapon left in the pack still puts on: its PACKED_GROUPS, as one
 * item with no model, and its second model (extra_wearable), which TF2 puts
 * on with the weapon whatever he holds: a banner's backpack, the Quick-Fix's
 * pack with the body groups the weapon sets. The stage leaves that model
 * off when it rides the gun's bones (StageItem.packed: a Botkiller's head
 * goes away with the gun). */
export function packedItems(entry: CatalogEntry, paint?: number): StageItem[] {
	const out: StageItem[] = [];
	if (entry.x && entry.x !== entry.m) {
		out.push({
			bodygroups: setGroups(entry),
			model: entry.x,
			packed: true,
			paint,
		});
	}
	const bodygroups = Object.fromEntries(
		Object.entries(setGroups(entry)).filter(([group]) =>
			PACKED_GROUPS.includes(group)
		)
	);
	if (Object.keys(bodygroups).length > 0) {
		out.push({ bodygroups, model: "" });
	}
	return out;
}

/** Whether an item puts anything on or changes the body. */
function changesMerc(item: StageItem): boolean {
	return Boolean(item.model) || Object.keys(item.bodygroups ?? {}).length > 0;
}

export interface Outfit {
	/** The slot of the weapon in the merc's hands. */
	held?: string;
	items: StageItem[];
	/** The stand pose of the weapon in his hands: its anim slot, else its
	 * slot. */
	pose?: string;
}

/**
 * What a class wears for a set of picks. The merc holds one weapon, as in
 * TF2's loadout preview: the primary, or the first weapon that is held
 * rather than worn, in the stand pose of its anim slot. Worn weapons (boots, shields) and every cosmetic go on
 * too, and a weapon left in the pack puts on only its PACKED_GROUPS and its
 * second model (packedItems). Empty
 * weapon slots fall back to stock. `hold` puts that slot's
 * weapon in the merc's hands instead, if it is a held one.
 */
export function outfitFor(
	catalog: ClassCatalog,
	picks: readonly ItemPick[],
	hold?: string
): Outfit {
	const items: StageItem[] = [];
	let held: string | undefined;
	let pose: string | undefined;
	const order = hold
		? [hold, ...HELD_ORDER.filter((slot) => slot !== hold)]
		: HELD_ORDER;
	for (const slot of order) {
		const pick = picks.find(
			(candidate) => catalogItem(catalog, candidate.defindex)?.s === slot
		);
		const defindex = pick?.defindex ?? catalog.stock[slot];
		if (defindex === undefined) {
			continue;
		}
		const entry = pick
			? entryFor(catalog, pick)
			: catalogItem(catalog, defindex);
		if (!entry) {
			continue;
		}
		if (entry.w) {
			items.push(...toItems(entry, pick?.paint));
		} else if (held) {
			items.push(...packedItems(entry, pick?.paint));
		} else {
			held = slot;
			pose = entry.a ?? slot;
			items.push(...toItems(entry, pick?.paint, true));
		}
	}
	for (const pick of picks) {
		const entry = entryFor(catalog, pick);
		if (entry?.s === "cosmetic") {
			items.push(...toItems(entry, pick.paint));
		}
	}
	return { held, items: items.filter(changesMerc), pose };
}
