import { describe, expect, test } from "bun:test";

import type { CosmeticItem } from "../cosmetics/types";
import type { TauntSource } from "../lobby/taunt-offers";
import {
	cosmeticStock,
	type StoreStock,
	storeTabs,
	tauntStock,
} from "./store-shelves";

const item = (
	id: string,
	kind: CosmeticItem["kind"],
	source: CosmeticItem["source"]
) => ({ blurb: "", id, kind, name: id, quality: "unique", source }) as never;

const NOTHING: StoreStock = {
	cosmetics: new Map(),
	money: false,
	spells: 0,
	taunts: 0,
};

const ids = (stock: StoreStock) => storeTabs(stock).map((tab) => tab.id);

describe("the Store shows a shelf only while it has stock", () => {
	test("cosmetic shelves follow what the Catalog sells for metal", () => {
		const stock = cosmeticStock([
			item("hat-a", "hat", { kind: "metal", scrap: 9 }),
			item("hat-b", "hat", { kind: "metal", scrap: 18 }),
			item("paint-a", "paint", { how: "Play a run", kind: "earned" }),
			item("frame-a", "frame", { kind: "metal", scrap: 27 }),
		]);
		expect(stock.get("hat")).toBe(2);
		expect(stock.has("paint")).toBe(false);
		const tabs = storeTabs({ ...NOTHING, cosmetics: stock });
		expect(tabs.map((tab) => tab.id)).toEqual(["hat", "frame"]);
		expect(tabs[0]?.count).toBe(2);
	});

	test("until the Catalog answers every sold kind stands, never an earned one", () => {
		const shown = ids({ ...NOTHING, cosmetics: null });
		expect(shown).toContain("hat");
		expect(shown).toContain("paint");
		expect(shown).not.toContain("title");
		expect(shown).not.toContain("unusual");
		expect(shown).not.toContain("taunts");
	});

	test("Taunts only while the Catalog sells a taunt (R-03)", () => {
		const none = new Map<string, TauntSource>();
		const earnedOnly = new Map<string, TauntSource>([
			["taunt-schadenfreude", { how: "Win a run", kind: "earned" }],
		]);
		const sold = new Map<string, TauntSource>([
			["taunt-schadenfreude", { kind: "metal", scrap: 18 }],
		]);
		expect(tauntStock(none)).toBe(0);
		expect(tauntStock(earnedOnly)).toBe(0);
		expect(tauntStock(sold)).toBe(1);
		expect(ids({ ...NOTHING, taunts: 0 })).not.toContain("taunts");
		expect(ids({ ...NOTHING, taunts: 1 })).toEqual(["taunts"]);
	});

	test("Spells only while the web sells them, Mann Co. only with money stock", () => {
		expect(ids({ ...NOTHING, spells: 3 })).toEqual(["spells"]);
		expect(ids({ ...NOTHING, money: true })).toEqual(["mann-co"]);
		expect(ids(NOTHING)).toEqual([]);
	});

	test("shelves keep the Loadout's order, Mann Co. last", () => {
		const stock = cosmeticStock([
			item("frame-a", "frame", { kind: "metal", scrap: 27 }),
			item("hat-a", "hat", { kind: "metal", scrap: 9 }),
		]);
		expect(
			ids({ cosmetics: stock, money: true, spells: 2, taunts: 1 })
		).toEqual(["hat", "taunts", "spells", "frame", "mann-co"]);
	});
});
