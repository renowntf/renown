// The common cosmetics (--common <models>): there is no public count of who
// owns what, so items_game.txt ranks them. First the Mann vs. Machine Tour of
// Duty badges; then the hats and miscs anyone can craft or find (craft_class
// "hat"), those in the old supply crates first, then by age (lower defindex
// has been around longer); Halloween items last. Tournament and community
// medals, Valve-only items, promos and other limited items (no craft_class)
// are left out. Whole items are taken, all their class models, until the
// model budget is spent.

import { child, type Node, text } from "../tf-schema/keyvalues";
import type { TfSchema } from "../tf-schema/schema";
import type { Catalog } from "./catalog";
import { entryModels, writeList } from "./lists";

/** Everything a supply crate can hold, its loot lists followed down. */
function inSupplyCrates(schema: TfSchema): Set<string> {
	const nameToDefindex = new Map<string, string>();
	for (const [defindex, raw] of Object.entries(schema.items)) {
		const name = typeof raw === "object" ? text(raw, "name") : undefined;
		if (name) {
			nameToDefindex.set(name.toLowerCase(), defindex);
		}
	}
	const lootLists = child(schema.game, "client_loot_lists") ?? {};
	const inCrate = new Set<string>();
	const walk = (list: Node, depth: number) => {
		for (const [key, value] of Object.entries(list)) {
			const sub = child(lootLists, key);
			if (sub && depth < 8) {
				walk(sub, depth + 1);
			} else if (typeof value === "string") {
				const defindex = nameToDefindex.get(key);
				if (defindex) {
					inCrate.add(defindex);
				}
			}
		}
	};
	for (const [name, list] of Object.entries(lootLists)) {
		if (typeof list === "object" && name.startsWith("supply_crate")) {
			walk(list, 0);
		}
	}
	return inCrate;
}

/** The cosmetics worth converting, most common first. */
function rankCosmetics(schema: TfSchema): { defindex: string; rank: number }[] {
	const inCrate = inSupplyCrates(schema);
	const ranked: { defindex: string; rank: number }[] = [];
	for (const [defindex, raw] of Object.entries(schema.items)) {
		if (typeof raw !== "object" || !/^\d+$/.test(defindex)) {
			continue;
		}
		const item = schema.resolve(raw);
		const prefabNames = ` ${text(raw, "prefab") ?? ""} `;
		const type = text(item, "item_type_name") ?? "";
		let rank: number;
		if (/^Tour of Duty Badge/i.test(text(item, "name") ?? "")) {
			rank = 0;
		} else if (
			/medal/i.test(type) ||
			/medal|\svalve\s/.test(prefabNames) ||
			text(item, "craft_class") !== "hat"
		) {
			continue;
		} else if (
			/halloween|zombie/.test(prefabNames) ||
			text(item, "holiday_restriction")
		) {
			rank = 4;
		} else if (inCrate.has(defindex)) {
			rank = 1;
		} else {
			rank = Number(defindex) < 30_000 ? 2 : 3;
		}
		ranked.push({ defindex, rank });
	}
	return ranked.sort(
		(a, b) => a.rank - b.rank || Number(a.defindex) - Number(b.defindex)
	);
}

/** Writes models-common.txt and icons-common.txt, in rank order. */
export function writeCommonLists(
	dir: string,
	schema: TfSchema,
	catalogs: readonly Catalog[],
	budget: number
): void {
	const ranked = rankCosmetics(schema);
	const models: string[] = [];
	const seenModels = new Set<string>();
	const icons = new Set<string>();
	let taken = 0;
	for (const { defindex } of ranked) {
		const own = new Set<string>();
		let icon: string | undefined;
		for (const entries of catalogs) {
			const entry = entries[defindex];
			if (entry?.s !== "cosmetic") {
				continue;
			}
			icon ??= entry.i;
			for (const key of entryModels(entry)) {
				if (!seenModels.has(key)) {
					own.add(key);
				}
			}
		}
		if (own.size === 0 && !icon) {
			continue;
		}
		if (models.length + own.size > budget) {
			break;
		}
		for (const key of own) {
			seenModels.add(key);
			models.push(key);
		}
		if (icon) {
			icons.add(icon);
		}
		taken += 1;
	}
	writeList(dir, "models-common.txt", models, false);
	writeList(dir, "icons-common.txt", icons, false);
	console.log(
		`common cosmetics: ${taken} of ${ranked.length} items, ${models.length} models, ${icons.size} icons`
	);
}
