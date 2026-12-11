// A robot's loadout, resolved the way TF2 equips a TFBot: the class's stock
// weapons, then every Item line of its templates and its own block in order,
// each one replacing what was in its loadout slot ("Each item will remove any
// existing item in its loadout slot", example.pop). WeaponRestrictions says
// which weapon it holds; without one it holds the first weapon it has of
// primary, secondary, melee, as a spawning player does. The model is the
// class's robot, its giant build when it is a MiniBoss, the Sentry Buster's
// for the sentry_buster icon (TF2's spawner rule).
//
// Item names resolve through items_game.txt (its `name` key, without case,
// as the game looks them up) to the definition index, and through the item
// catalog (tools/tf-items/catalog.ts, the merc loadout's own) to the model
// the class wears. robot-roster.ts writes the result into the roster.

import type {
	MvmRobotItem,
	MvmRobotLoadout,
} from "../packages/game-data/src/mvm-robot-loadout";
import { type AttributeValues, type Bot, CLASS_NAMES } from "./popfile-bots";
import { lower } from "./popfile-kv";
import { type Catalogs, type Entry, modelFor } from "./tf-items/catalog";
import { type ClassId, STOCK_ITEMS, TF_CLASSES } from "./tf-schema/classes";
import { child, type Node, text } from "./tf-schema/keyvalues";
import type { TfSchema } from "./tf-schema/schema";

/** The weapons a robot can hold, in the order a spawning player tries them. */
const HELD_ORDER = ["primary", "secondary", "melee"] as const;
const RESTRICTION_SLOT: Record<string, string> = {
	meleeonly: "melee",
	primaryonly: "primary",
	secondaryonly: "secondary",
};
/** items_game's anim_slot for a weapon TF2 never puts in the hands. */
const FORCE_NOT_USED = "force_not_used";
/** The classes TF2 has a giant robot build for (g_szBotBossModels names the
 * small robot for the rest). */
const GIANT_BUILDS = new Set(["scout", "soldier", "pyro", "demo", "heavy"]);
const BUSTER_ICON = "sentry_buster";
/** The CharacterAttributes that scales the robot's head bone. */
const HEAD_SCALE = "head scale";
const DEFINDEX = /^\d+$/;
/** The schema's slots for cosmetics. */
const COSMETIC_SLOTS = new Set(["head", "misc"]);

export interface LoadoutSource {
	catalogs: Catalogs;
	schema: TfSchema;
}

/** The site's class id ("demoman") and the model name ("demo"). */
function classOf(bot: Bot): { id: ClassId; model: string } {
	const id = lower(bot.className).replace("heavyweapons", "heavy") as ClassId;
	const found = TF_CLASSES.find(([classId]) => classId === id);
	if (!found) {
		throw new Error(`${bot.name}: no class ${bot.className}`);
	}
	return { id: found[0], model: found[1] };
}

/** The definition index items_game.txt gives an item name (without case,
 * as the game looks it up), or undefined. */
export function itemDefindex(schema: TfSchema, name: string) {
	return byName(schema).get(lower(name.trim()));
}

/** Definition indexes by lower-case items_game name. The first wins, as the
 * schema lists them. */
const nameIndexes = new WeakMap<TfSchema, Map<string, string>>();
function byName(schema: TfSchema): Map<string, string> {
	let hit = nameIndexes.get(schema);
	if (!hit) {
		hit = new Map();
		for (const [defindex, raw] of Object.entries(schema.items)) {
			const name = typeof raw === "object" ? text(raw, "name") : undefined;
			if (name && DEFINDEX.test(defindex) && !hit.has(lower(name))) {
				hit.set(lower(name), defindex);
			}
		}
		nameIndexes.set(schema, hit);
	}
	return hit;
}

/** The look an item's ItemAttributes give it: TF2's "item style override",
 * and its paint ("set item tint RGB", the BLU one "set item tint RGB 2"
 * first, robots being BLU). */
interface ItemLook {
	paint?: number;
	style?: number;
}

const STYLE_OVERRIDE = "item style override";
const TINTS = ["set item tint rgb 2", "set item tint rgb"] as const;

function itemLook(values: AttributeValues | undefined): ItemLook {
	const look: ItemLook = {};
	const style = values?.[STYLE_OVERRIDE];
	if (style !== undefined && Number.isFinite(Number(style))) {
		look.style = Number(style);
	}
	const tint = TINTS.map((key) => values?.[key]).find(
		(value) => value !== undefined && Number(value) > 0
	);
	if (tint !== undefined) {
		look.paint = Number(tint);
	}
	return look;
}

/** One item as the robot carries it, from the class's catalog entry, in
 * the look its ItemAttributes give it. */
function carried(
	source: LoadoutSource,
	classId: ClassId,
	defindex: string,
	label: string,
	attributes: Bot["itemAttributes"]
): MvmRobotItem {
	const raw = source.schema.items[defindex];
	const item = typeof raw === "object" ? source.schema.resolve(raw) : {};
	const entry =
		(source.catalogs.byClass.get(classId)?.[defindex] as Entry | undefined) ??
		unnamedEntry(source, item, classId, defindex);
	if (!entry) {
		throw new Error(
			`${label}: item ${defindex} is not one ${classId} can carry`
		);
	}
	const anim = text(item, "anim_slot")?.trim().toLowerCase() || undefined;
	// ItemAttributes name the item as items_game.txt does.
	const look = itemLook(attributes[lower(text(item, "name") ?? "")]);
	// An item with styles wears its first style's model unless the template
	// overrides the style.
	const style = entry.st?.[String(look.style ?? 0)];
	const model = style?.m ?? entry.m;
	const out: MvmRobotItem = { id: Number(defindex), slot: entry.s };
	if (model) {
		out.model = model;
	}
	if (look.style !== undefined) {
		out.style = look.style;
	}
	if (look.paint !== undefined) {
		out.paint = look.paint;
	}
	if (
		entry.s === "cosmetic" &&
		loadoutSlot(source, defindex, classId) === "head"
	) {
		out.head = true;
	}
	if (entry.s !== "cosmetic") {
		if (entry.w || anim === FORCE_NOT_USED) {
			out.worn = true;
		} else if (anim && anim !== entry.s) {
			out.anim = anim;
		}
	}
	if (entry.x) {
		out.extra = entry.x;
	}
	return out;
}

/**
 * The catalog keeps only items with an English name; a few the game gives
 * robots have none (the gate bots' lights, "#TF_GateBot_Light"). Those are
 * read from the schema with the catalog's own model rule.
 */
function unnamedEntry(
	source: LoadoutSource,
	item: Node,
	classId: ClassId,
	defindex: string
): Entry | undefined {
	const slot = loadoutSlot(source, defindex, classId);
	const modelName = TF_CLASSES.find(([id]) => id === classId)?.[1] ?? classId;
	const model = modelFor(item, modelName, classId);
	if (COSMETIC_SLOTS.has(slot)) {
		return model ? { m: model, n: defindex, s: "cosmetic" } : undefined;
	}
	if (!slot) {
		return;
	}
	const worn = text(item, "item_class")
		?.toLowerCase()
		.startsWith("tf_wearable");
	return { m: model, n: defindex, s: slot, ...(worn ? { w: 1 as const } : {}) };
}

/** The loadout slot an item takes for the class: its used_by_classes value
 * when that names one, else its item_slot. Cosmetics share the slot TF2
 * gives them (head or misc). */
export function loadoutSlot(
	source: LoadoutSource,
	defindex: string,
	classId: ClassId
) {
	const raw = source.schema.items[defindex];
	const item = typeof raw === "object" ? source.schema.resolve(raw) : {};
	const used = text(child(item, "used_by_classes"), classId);
	return lower(used && used !== "1" ? used : (text(item, "item_slot") ?? ""));
}

export function robotModel(bot: Bot): string {
	const { model } = classOf(bot);
	if (lower(bot.icon) === BUSTER_ICON && model === "demo") {
		return "sentry_buster";
	}
	const miniBoss = bot.attributes.some((a) => lower(a) === "miniboss");
	return miniBoss && GIANT_BUILDS.has(model) ? `${model}_boss` : model;
}

/** The robot's whole loadout, as TF2 equips it at spawn. */
export function resolveLoadout(
	source: LoadoutSource,
	bot: Bot
): MvmRobotLoadout {
	const { id: classId } = classOf(bot);
	const label = `${bot.name} (${CLASS_NAMES[lower(bot.className)] ?? bot.className})`;
	const slots = new Map<string, MvmRobotItem>();
	const carry = (defindex: string) =>
		carried(source, classId, defindex, label, bot.itemAttributes);
	for (const [slot, defindex] of Object.entries(STOCK_ITEMS[classId])) {
		slots.set(slot, carry(String(defindex)));
	}
	for (const name of bot.items) {
		const defindex = itemDefindex(source.schema, name);
		if (!defindex) {
			throw new Error(`${label}: items_game.txt has no item "${name}"`);
		}
		slots.set(loadoutSlot(source, defindex, classId), carry(defindex));
	}
	const restricted =
		RESTRICTION_SLOT[lower(bot.weaponRestrictions ?? "")] ?? undefined;
	const holdable = (slot: string) => {
		const item = slots.get(slot);
		return item && item.slot !== "cosmetic" && !item.worn;
	};
	const held =
		(restricted && holdable(restricted) ? restricted : undefined) ??
		HELD_ORDER.find(holdable) ??
		null;
	const heldItem = held ? slots.get(held) : undefined;
	const loadout: MvmRobotLoadout = {
		held,
		items: [...slots.values()],
		model: robotModel(bot),
		pose: heldItem ? (heldItem.anim ?? heldItem.slot) : null,
		skin: "blu",
	};
	if (restricted) {
		loadout.restriction = restricted;
	}
	if (bot.scale !== null) {
		loadout.scale = bot.scale;
	}
	const headScale = Number(bot.characterAttributes[HEAD_SCALE]);
	if (Number.isFinite(headScale) && headScale > 0 && headScale !== 1) {
		loadout.headScale = headScale;
	}
	return loadout;
}
