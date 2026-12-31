// The roster rows: one per folded weapon, in class, slot and index order,
// as packages/game-data/src/tf2-weapons.generated.ts lists them.

import {
	type ClassId,
	CLASS_IDS,
	WEAPON_SLOTS,
	type WeaponSlot,
} from "../tf-schema/classes";
import type { TfSchema } from "../tf-schema/schema";
import { attributeLineWriter, clean, type Line } from "./attribute-lines";
import { classesOf, type Group } from "./fold";
import { kebab, shortName } from "./names";

export interface RosterWeapon {
	classSlots: Record<string, WeaponSlot | undefined>;
	classes: ClassId[];
	/** Of a flat damage penalty, in percent; left out when it has none. */
	damagePenalty?: number;
	defindex: number;
	description: string;
	icon: string;
	/** The backpack image weapon-icons.py exports; not in the roster file. */
	iconSource: string;
	id: string;
	itemClass: string;
	lines: Line[];
	model: string;
	name: string;
	shortName: string;
	slot: WeaponSlot;
	variants: number[];
}

// The flat penalty in a weapon's lines ("-75% damage penalty"). Afterburn and
// sapper penalties do not count: they are not what hits a Tank.
function damagePenalty(lines: readonly Line[]): number | undefined {
	for (const line of lines) {
		const penalty = /^-(\d+)% damage penalty$/i.exec(line.text);
		if (penalty) {
			return Number(penalty[1]);
		}
	}
	return undefined;
}

export function buildWeapons(
	schema: TfSchema,
	groups: readonly Group[]
): RosterWeapon[] {
	const attributeLines = attributeLineWriter(schema);
	const weapons = groups.map((group): RosterWeapon => {
		const classes = classesOf(group.classSlots);
		const first = classes[0] as ClassId;
		const id = kebab(group.name);
		const defindexes = [...new Set(group.members.map((m) => m.defindex))].sort(
			(a, b) => a - b
		);
		const base = group.base;
		const iconSource =
			base.icon || group.members.find((m) => m.icon)?.icon || "";
		const lines = attributeLines(base);
		return {
			classSlots: Object.fromEntries(
				classes.map((cls) => [cls, group.classSlots[cls]])
			),
			classes,
			damagePenalty: damagePenalty(lines),
			defindex: base.defindex,
			description: base.description
				.split("\n")
				.map(clean)
				.filter(Boolean)
				.join("\n"),
			icon: `/assets/renown/weapons/${id}.webp`,
			iconSource,
			id,
			itemClass: base.itemClass,
			lines,
			model: base.model || group.members.find((m) => m.model)?.model || "",
			name: group.name,
			shortName: shortName(group.name),
			slot: group.classSlots[first] as WeaponSlot,
			variants: defindexes.filter((d) => d !== base.defindex),
		};
	});
	return weapons.sort(
		(a, b) =>
			CLASS_IDS.indexOf(a.classes[0] as ClassId) -
				CLASS_IDS.indexOf(b.classes[0] as ClassId) ||
			WEAPON_SLOTS.indexOf(a.slot) - WEAPON_SLOTS.indexOf(b.slot) ||
			a.defindex - b.defindex
	);
}
