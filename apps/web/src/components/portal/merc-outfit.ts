// What a merc wears for a TF2 class loadout: which models go on, and which
// body groups each item switches once its model is on. merc-dress.ts loads
// and binds the models; merc-bodygroups.ts switches the groups.

import type { TfClassLoadout, TfWornItem } from "@renown/game-data";

import type { BodygroupChoices } from "./merc-bodygroups";
import type { TfCatalogEntry, TfClassCatalog } from "./merc-dress";

/** One model to put on, with the body groups its item switches. */
export interface MercPart {
	/** The item's body group choices (a hat hides the hat hair). They are
	 * switched only once this model is on the merc; an item with a second
	 * model (a backpack, a quiver) lists them on both, so either one on is
	 * enough. */
	groups: BodygroupChoices;
	key: string;
	model: string;
	paint?: number;
}

/** What the stage loads for one loadout: models, and body group choices. */
export interface MercDress {
	/** Body groups of items that have no model of their own, switched at
	 * once: the Gunslinger is the Engineer's arm, held or left in the pack. */
	bodyOnly: Record<string, number>;
	/** The slot of the weapon in the merc's hands, for its stand pose. */
	held?: string;
	parts: MercPart[];
}

const WEAPON_ORDER = ["primary", "secondary", "melee"] as const;

/** The worn item's catalog entry, with its style laid over. */
export function wornEntry(
	catalog: TfClassCatalog,
	item: TfWornItem
): TfCatalogEntry | undefined {
	const entry = catalog.items[String(item.defindex)];
	if (!entry) {
		return;
	}
	const style = item.style === undefined ? undefined : entry.st?.[item.style];
	if (!style) {
		return entry;
	}
	return {
		...entry,
		b: { ...entry.b, ...style.b },
		m: style.m ?? entry.m,
	};
}

/** The groups an entry switches (all, or only the one named), choice 0
 * left out: it is what a group shows anyway. */
function choicesOf(entry: TfCatalogEntry, only?: string) {
	const groups: Record<string, number> = {};
	for (const [group, value] of Object.entries(entry.b ?? {})) {
		if (value > 0 && (!only || group === only)) {
			groups[group] = value;
		}
	}
	return groups;
}

/**
 * The models to put on the merc for a class loadout. The merc holds one
 * weapon, as in TF2's loadout preview: the primary, or the first weapon that
 * is held rather than worn. Worn weapons (boots, shields, backpacks) and
 * every cosmetic go on too. Empty weapon slots fall back to stock.
 */
export function dressFor(
	catalog: TfClassCatalog,
	loadout: TfClassLoadout
): MercDress {
	const bodyOnly: Record<string, number> = {};
	const parts: MercPart[] = [];
	const switchNow = (groups: Record<string, number>) => {
		for (const [group, value] of Object.entries(groups)) {
			bodyOnly[group] = Math.max(bodyOnly[group] ?? 0, value);
		}
	};
	const add = (entry: TfCatalogEntry, key: string, paint?: number) => {
		const groups = choicesOf(entry);
		if (!(entry.m || entry.x)) {
			switchNow(groups);
			return;
		}
		if (entry.m) {
			parts.push({ groups, key, model: entry.m, paint });
		}
		if (entry.x) {
			parts.push({ groups, key: `${key}:x`, model: entry.x, paint });
		}
	};

	let held: string | undefined;
	for (const slot of WEAPON_ORDER) {
		const worn = loadout.find((item) => {
			const entry = catalog.items[String(item.defindex)];
			return entry ? entry.s === slot : item.position === slot;
		});
		const defindex = worn?.defindex ?? catalog.stock[slot];
		if (defindex === undefined) {
			continue;
		}
		const entry = worn
			? wornEntry(catalog, worn)
			: catalog.items[String(defindex)];
		if (!entry) {
			continue;
		}
		if (entry.w) {
			add(entry, `${slot}:${defindex}`, worn?.paint);
		} else if (held) {
			// A weapon left in the pack switches nothing, bar the Gunslinger:
			// it is the Engineer's hand whatever he holds.
			switchNow(choicesOf(entry, "rightarm"));
		} else {
			held = slot;
			add(entry, `${slot}:${defindex}`, worn?.paint);
		}
	}
	for (const item of loadout) {
		const entry = wornEntry(catalog, item);
		if (entry?.s === "cosmetic") {
			add(entry, `${item.position}:${item.defindex}`, item.paint);
		}
	}
	return { bodyOnly, held, parts };
}
