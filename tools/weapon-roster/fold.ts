// Folding: reskins and special editions (Festive, Botkiller, Upgradeable,
// war paints, promo and gold copies) join the weapon they copy, so each
// weapon is mastered once.

import { CLASS_IDS, type ClassId, STOCK_ITEMS } from "../tf-schema/classes";
import type { ClassSlots, Raw } from "./items";

export interface Group {
	base: Raw;
	classSlots: ClassSlots;
	members: Raw[];
	name: string;
	signatures: Set<string>;
}

// Reskins whose schema entry differs from the original only in numbers
// that do not change play.
const RESKIN_OF: Readonly<Record<string, string>> = {
	Fishcake: "Dalokohs Bar",
};

/** The classes that hold a weapon, in class order. */
export function classesOf(slots: ClassSlots): ClassId[] {
	return CLASS_IDS.filter((cls) => slots[cls]);
}

// Special-edition names fold into the weapon's own name.
function baseName(raw: Raw): string {
	let name = raw.name.replace(/^The /, "");
	name = name.replace(/^Festive /, "");
	name = name.replace(
		/^(Rust|Blood|Carbonado|Diamond|Silver|Gold) Botkiller (.+?) Mk\.?\s?I+$/,
		"$2"
	);
	name = name.replace(/^(Upgradeable|Reissued) /, "");
	return RESKIN_OF[name] ?? name;
}

// First pass: one group per name. The stock items and their Upgradeable,
// Festive, Botkiller and war paint copies share a name.
function groupByName(raws: readonly Raw[]): Map<string, Group> {
	const byName = new Map<string, Group>();
	for (const raw of raws) {
		const name = baseName(raw);
		const group = byName.get(name);
		if (group) {
			group.members.push(raw);
			group.signatures.add(raw.signature);
			group.classSlots = { ...raw.classSlots, ...group.classSlots };
		} else {
			byName.set(name, {
				base: raw,
				classSlots: { ...raw.classSlots },
				members: [raw],
				name,
				signatures: new Set([raw.signature]),
			});
		}
	}
	return byName;
}

/** The weapons, each with its copies as members, and a line per fold. */
export function foldWeapons(raws: readonly Raw[]): {
	groups: Group[];
	reskins: string[];
} {
	// Second pass: a weapon with the same item class, the same gameplay
	// attributes and no new classes is a reskin of the earlier one.
	const groups: Group[] = [];
	const reskins: string[] = [];
	for (const group of groupByName(raws).values()) {
		const gameplay = group.base.signature.split("|")[1];
		// The all-class melee reskins (Frying Pan, Saxxy, Prinny Machete and
		// friends) copy each holder's stock melee.
		if (group.base.itemClass === "saxxy" && !gameplay) {
			for (const cls of classesOf(group.classSlots)) {
				const stock = groups.find(
					(g) => g.base.defindex === STOCK_ITEMS[cls].melee
				);
				stock?.members.push(...group.members);
			}
			reskins.push(`${group.name} -> stock melee`);
			continue;
		}
		const original = groups.find(
			(g) =>
				g.signatures.has(group.base.signature) &&
				classesOf(group.classSlots).every((cls) => g.classSlots[cls])
		);
		if (original) {
			original.members.push(...group.members);
			reskins.push(`${group.name} -> ${original.name}`);
			continue;
		}
		groups.push(group);
	}
	return { groups, reskins };
}
