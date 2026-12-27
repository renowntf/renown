// The weapons in TF2's item schema that a merc can equip and master: one Raw
// per item definition, before reskins fold together (fold.ts).

import {
	CLASS_IDS,
	type ClassId,
	isWeaponSlot,
	type WeaponSlot,
} from "../tf-schema/classes";
import { child, type Node, text } from "../tf-schema/keyvalues";
import type { TfSchema } from "../tf-schema/schema";

export type ClassSlots = Partial<Record<ClassId, WeaponSlot>>;

export interface Raw {
	attributes: { name: string; value: string }[];
	classSlots: ClassSlots;
	defindex: number;
	description: string;
	icon: string;
	itemClass: string;
	model: string;
	name: string;
	rawName: string;
	/** Item class and gameplay attributes: equal signatures play the same. */
	signature: string;
}

// Items in a weapon slot that are not weapons to master: the Destruction
// PDA, the Disguise Kit and the Engineer's toolbox only do their one job.
// (tf_weapon_builder is also the Spy's stock Sapper, which is kept.)
const NOT_MASTERED = new Set([
	"tf_weapon_pda_engineer_destroy",
	"tf_weapon_pda_spy",
	"tf_weapon_grapplinghook",
	"tf_weapon_spellbook",
	"tf_weapon_passtime_gun",
	"saxxy_taunt",
]);

// Attributes that only change looks, sounds, trading or bookkeeping. The
// rest decide what a weapon does, and two items with the same item class,
// the same classes and the same gameplay attributes are one weapon.
const COSMETIC_ATTRIBUTE =
	/kill eater|killstreak|stattrak|style|fancy|limited quantity|australium|tint|paint|festiv|particle|taunt|viewmodel|inspect|vision opt|pyrovision|trade|tradable|marketable|craft|gift|quality|spell|cosmetic|loot|unusual|sheen|decal|custom name|custom desc|cannot|tool|series|supply crate|collection|sound|voice|model|skin|texture|material|wear|seed|footstep|mvm completed|xifier|commodity|elevate|strange|level|halloween|deactive date|weapon_allow|unique craft|makers mark|gifter|event date|show|drop|item_meter|meter_label|anim|rarity|set item|always|purchased|preview|ragdoll|turn to gold|medieval|gib|fish damage override|breadgloves|override projectile type|giger counter|jarate description|lunchbox adds minicrits|hidden primary max ammo/i;

// Robot-only items, never in a merc's loadout.
const ROBOT_ONLY = new Set([850]);

/** A schema text as shown: a "#Token" in English ("" when TF2 has none),
 * any other text as it is. */
export function shown(schema: TfSchema, token: string): string {
	return token.startsWith("#") ? (schema.localize(token) ?? "") : token;
}

function value(node: Node | undefined, key: string): string {
	return text(node, key) ?? "";
}

/** Which slot each class holds the item in, or null when it is no weapon a
 * merc masters. */
function classSlotsOf(
	item: Node,
	key: string,
	itemClass: string
): ClassSlots | null {
	const baseSlot = value(item, "item_slot");
	if (!isWeaponSlot(baseSlot)) {
		return null;
	}
	const classSlots: ClassSlots = {};
	for (const [cls, slot] of Object.entries(
		child(item, "used_by_classes") ?? {}
	)) {
		const id = cls.toLowerCase() as ClassId;
		if (!CLASS_IDS.includes(id) || typeof slot !== "string") {
			continue;
		}
		classSlots[id] = isWeaponSlot(slot) ? slot : baseSlot;
	}
	if (
		Object.keys(classSlots).length === 0 ||
		ROBOT_ONLY.has(Number(key)) ||
		(itemClass === "tf_weapon_builder" && !classSlots.spy)
	) {
		return null;
	}
	// The Spy's loadout screen calls the Revolver his primary and the Sapper
	// his secondary; the schema files them as secondary and building.
	if (classSlots.spy === "secondary") {
		classSlots.spy = "primary";
	} else if (classSlots.spy === "building") {
		classSlots.spy = "secondary";
	}
	return classSlots;
}

function attributesOf(item: Node): Raw["attributes"] {
	const attributes: Raw["attributes"] = [];
	for (const [name, attr] of Object.entries(child(item, "attributes") ?? {})) {
		attributes.push({
			name,
			value: typeof attr === "object" ? value(attr, "value") : attr,
		});
	}
	for (const [name, attr] of Object.entries(
		child(item, "static_attrs") ?? {}
	)) {
		if (typeof attr === "string") {
			attributes.push({ name, value: attr });
		}
	}
	return attributes;
}

function modelOf(item: Node): string {
	const attached = child(child(child(item, "visuals"), "attached_models"), "0");
	return (
		value(item, "model_world") ||
		value(item, "model_player") ||
		value(attached, "model") ||
		value(item, "extra_wearable") ||
		String(Object.values(child(item, "model_player_per_class") ?? {})[0] ?? "")
	);
}

/** Every masterable weapon item, by definition index. */
export function readWeaponItems(schema: TfSchema): Raw[] {
	const raws: Raw[] = [];
	for (const [key, entry] of Object.entries(schema.items)) {
		if (!/^\d+$/.test(key) || typeof entry !== "object") {
			continue;
		}
		const item = schema.resolve(entry);
		// A class's own copy of a stock weapon is hidden too: the Shotgun of a
		// Soldier, Pyro and Heavy, and the Pistol of a Scout.
		if (value(item, "hidden") === "1" && value(item, "baseitem") !== "1") {
			continue;
		}
		const itemClass = value(item, "item_class");
		if (
			!itemClass ||
			NOT_MASTERED.has(itemClass) ||
			!(
				itemClass.startsWith("tf_weapon") ||
				itemClass.startsWith("tf_wearable") ||
				itemClass === "saxxy"
			)
		) {
			continue;
		}
		const classSlots = classSlotsOf(item, key, itemClass);
		if (!classSlots) {
			continue;
		}
		const attributes = attributesOf(item);
		const gameplay = attributes
			.filter((attr) => !COSMETIC_ATTRIBUTE.test(attr.name))
			.map(
				(attr) =>
					`${attr.name.toLowerCase()}=${Number(attr.value) || attr.value}`
			)
			.sort();
		raws.push({
			attributes,
			classSlots,
			defindex: Number(key),
			description: shown(schema, value(item, "item_description")),
			icon: value(item, "image_inventory"),
			itemClass,
			model: modelOf(item),
			name: shown(schema, value(item, "item_name")) || value(item, "name"),
			rawName: value(item, "name"),
			signature: `${itemClass.replace(/_primary$|_soldier$|_hwg$|_pyro$|_scout$/, "")}|${gameplay.join(",")}`,
		});
	}
	return raws.sort((a, b) => a.defindex - b.defindex);
}
