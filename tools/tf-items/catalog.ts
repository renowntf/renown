// The item catalog the 3D merc reads: per class, every weapon and cosmetic
// it can equip by definition index, with name, slot, model, backpack icon
// and the body groups it hides. Names and paths come from Valve's files.

import { type ClassId, isWeaponSlot, TF_CLASSES } from "../tf-schema/classes";
import { child, type Node, text } from "../tf-schema/keyvalues";
import type { TfSchema } from "../tf-schema/schema";

export interface Entry {
	/** Name, as TF2 shows it. */
	n: string;
	/** Slot: primary, secondary, melee, pda, pda2, building, or cosmetic. */
	s: string;
	/** Model, under models/ and without .mdl. */
	m?: string;
	/** Backpack icon, under materials/ and without .vtf. */
	i?: string;
	/** Body groups this item sets on the merc: { hat: 1 }. */
	b?: Record<string, number>;
	/** A weapon worn rather than held: boots, shields, the Razorback. */
	w?: 1;
	/** The stand pose TF2 holds the weapon in (items_game's anim_slot), when
	 * it is not its slot (`s`). The Demoman's Grenade Launcher stands in
	 * "secondary", Bonk! in "item1". */
	a?: string;
	/** A second model that comes with it (a sheath, a quiver, a banner's
	 * backpack): items_game's extra_wearable. */
	x?: string;
	/** Styles that change the model or hide more: { "1": { m, b } }. */
	st?: Record<string, { m?: string; b?: Record<string, number> }>;
}

export type Catalog = Record<string, Entry>;

export interface Catalogs {
	/** Each class's catalog by definition index. */
	byClass: Map<ClassId, Catalog>;
	/** Every model and icon any entry names. */
	allModels: Set<string>;
	allIcons: Set<string>;
	/** Items by lower-case name, with the classes that can equip them. */
	byName: Map<string, { defindex: string; classes: string[] }[]>;
	/** How many items made it into at least one catalog. */
	kept: number;
}

const COSMETIC_SLOTS = new Set(["head", "misc"]);

/** The anim_slot of a weapon TF2 never puts in the hands (shields, boots,
 * cloak watches): the game gives it no stand pose, so it is worn. */
const FORCE_NOT_USED = "force_not_used";

/**
 * The slot whose stand pose TF2 holds a weapon in: items_game's anim_slot in
 * lower case (stand_<SLOT> on the class model), or undefined when the item
 * has none (or an empty one) and the game takes its own slot.
 *
 * The game takes the weapon script's WeaponType when there is no anim_slot;
 * for every weapon in the schema of 8 Dec 2026 that has none, the WeaponType
 * of its scripts/tf_weapon_*.ctx is its item slot, so the slot stands in for
 * it. Designer's anim_slots.py (the model sweep of 8 Dec 2026) first listed
 * the 129 items whose anim_slot differs from their slot; this reads the same
 * key through the same prefabs, with the schema reader this tool has.
 * Same rule as titan.tf's tools/tf-assets/item_catalog.py.
 */
export function animSlot(item: Node): string | undefined {
	return text(item, "anim_slot")?.trim().toLowerCase() || undefined;
}

/** Marks a weapon worn when it is a wearable, acts as one (items_game's
 * act_as_wearable: the B.A.S.E. Jumper, whose only model is its pack) or TF2
 * never holds it, or gives a held one the anim slot it stands in when that
 * is not its slot. */
function heldRole(entry: Entry, item: Node, wornWeapon: boolean) {
	const anim = animSlot(item);
	const actsWorn = text(item, "act_as_wearable") === "1";
	if (wornWeapon || actsWorn || anim === FORCE_NOT_USED) {
		entry.w = 1;
	} else if (anim && anim !== entry.s) {
		entry.a = anim;
	}
}

function modelKey(path: string | undefined): string | undefined {
	if (!path) {
		return undefined;
	}
	const clean = path.replace(/\\/g, "/").toLowerCase().trim();
	if (!clean.endsWith(".mdl")) {
		return undefined;
	}
	return clean.replace(/^\/?models\//, "").replace(/\.mdl$/, "");
}

/** The model a class wears for this item, or for one of its styles. */
export function modelFor(
	node: Node,
	modelName: string,
	classId: string
): string | undefined {
	const perClass = child(node, "model_player_per_class");
	if (perClass) {
		const own =
			text(perClass, classId) ??
			text(perClass, modelName) ??
			text(perClass, "basename")?.replace(/%s/g, modelName);
		const key = modelKey(own);
		if (key) {
			return key;
		}
	}
	return modelKey(text(node, "model_player"));
}

function bodygroups(
	node: Node | undefined
): Record<string, number> | undefined {
	const groups = child(node, "player_bodygroups");
	if (!groups) {
		return undefined;
	}
	const out: Record<string, number> = {};
	for (const [name, value] of Object.entries(groups)) {
		const choice = Number(value);
		if (typeof value === "string" && Number.isFinite(choice)) {
			out[name.toLowerCase()] = choice;
		}
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

/** The styles that change the model or hide more body groups. */
function styleChanges(
	styles: Node,
	model: string | undefined,
	modelName: string,
	classId: string,
	allModels: Set<string>
): Entry["st"] {
	const out: NonNullable<Entry["st"]> = {};
	for (const [index, style] of Object.entries(styles)) {
		if (typeof style !== "object") {
			continue;
		}
		const styleModel = modelFor(style, modelName, classId);
		const extraHides = child(style, "additional_hidden_bodygroups");
		const change: { m?: string; b?: Record<string, number> } = {};
		if (styleModel && styleModel !== model) {
			change.m = styleModel;
			allModels.add(styleModel);
		}
		if (extraHides) {
			change.b = Object.fromEntries(
				Object.keys(extraHides).map((group) => [group.toLowerCase(), 1])
			);
		}
		if (change.m || change.b) {
			out[index] = change;
		}
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

export function buildCatalogs(schema: TfSchema): Catalogs {
	const byClass = new Map<ClassId, Catalog>(TF_CLASSES.map(([id]) => [id, {}]));
	const allModels = new Set<string>();
	const allIcons = new Set<string>();
	const byName = new Map<string, { defindex: string; classes: string[] }[]>();
	let kept = 0;
	for (const [defindex, raw] of Object.entries(schema.items)) {
		if (typeof raw !== "object" || !/^\d+$/.test(defindex)) {
			continue;
		}
		const item = schema.resolve(raw);
		const baseSlot = text(item, "item_slot")?.toLowerCase();
		const itemClass = text(item, "item_class")?.toLowerCase() ?? "";
		const used = child(item, "used_by_classes");
		const visuals = child(item, "visuals");
		const proper = text(item, "propername") === "1";
		const localized = schema.localize(text(item, "item_name"));
		if (!localized) {
			continue;
		}
		const name = proper ? `The ${localized}` : localized;
		const icon = text(item, "image_inventory")
			?.replace(/\\/g, "/")
			.toLowerCase();
		const attach = text(item, "attach_to_hands") === "1";
		const wornWeapon = itemClass.startsWith("tf_wearable");
		const styles = child(visuals, "styles");
		const extra = modelKey(text(item, "extra_wearable"));
		const classes: string[] = [];

		for (const [classId, modelName] of TF_CLASSES) {
			const usedValue = used ? text(used, classId) : undefined;
			// No class list at all means every class (all-class cosmetics).
			if (used && usedValue === undefined) {
				continue;
			}
			const slotRaw =
				usedValue && usedValue !== "1" ? usedValue.toLowerCase() : baseSlot;
			if (!slotRaw) {
				continue;
			}
			const cosmetic = COSMETIC_SLOTS.has(slotRaw);
			if (!(cosmetic || isWeaponSlot(slotRaw))) {
				continue;
			}
			let model = modelFor(item, modelName, classId);
			if (!cosmetic && !wornWeapon && !attach) {
				// An old-style weapon: model_player is the first-person model with
				// arms; the one a merc holds is model_world.
				model = modelKey(text(item, "model_world")) ?? model;
				if (model?.includes("/v_models/")) {
					model = undefined;
				}
			}
			if (!model && cosmetic) {
				continue;
			}
			const entry: Entry = { n: name, s: cosmetic ? "cosmetic" : slotRaw };
			if (model) {
				entry.m = model;
				allModels.add(model);
			}
			if (icon) {
				entry.i = icon;
				allIcons.add(icon);
			}
			const hides = bodygroups(visuals);
			if (hides) {
				entry.b = hides;
			}
			if (!cosmetic) {
				heldRole(entry, item, wornWeapon);
			}
			if (extra) {
				entry.x = extra;
				allModels.add(extra);
			}
			const changes = styles
				? styleChanges(styles, model, modelName, classId, allModels)
				: undefined;
			if (changes) {
				entry.st = changes;
			}
			(byClass.get(classId) as Catalog)[defindex] = entry;
			classes.push(classId);
		}
		if (classes.length > 0) {
			kept += 1;
			const list = byName.get(name.toLowerCase()) ?? [];
			list.push({ classes, defindex });
			byName.set(name.toLowerCase(), list);
		}
	}
	return { allIcons, allModels, byClass, byName, kept };
}
