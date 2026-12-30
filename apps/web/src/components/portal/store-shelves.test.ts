import { describe, expect, test } from "bun:test";

import type { CosmeticItem } from "../cosmetics/types";
import type { PlayGate } from "../enlistment";
import type { TauntSource } from "../lobby/taunt-offers";
import {
	cosmeticStock,
	type SpellShelf,
	type StoreStock,
	spellShelf,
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
	spells: null,
	taunts: 0,
};

const SOLD: SpellShelf = { count: 9, mode: "buy" };

const ids = (stock: StoreStock) => storeTabs(stock).map((tab) => tab.id);

describe("the Store shows a shelf only while it has stock", () => {
	test("cosmetic shelves follow what the Catalog sells for bars", () => {
		const stock = cosmeticStock([
			item("hat-a", "hat", { bars: 9, kind: "bars" }),
			item("hat-b", "hat", { bars: 18, kind: "bars" }),
			item("paint-a", "paint", { how: "Play a run", kind: "earned" }),
			item("frame-a", "frame", { bars: 27, kind: "bars" }),
		]);
		expect(stock.get("hat")).toBe(2);
		expect(stock.has("paint")).toBe(false);
		const tabs = storeTabs({ ...NOTHING, cosmetics: stock });
		expect(tabs.map((tab) => tab.id)).toEqual(["hat", "frame"]);
		expect(tabs[0]?.count).toBe(2);
	});

	test("a Noise Maker without a sound is no stock (renown#672)", () => {
		const stock = cosmeticStock([
			item("noisemaker-a", "noisemaker", { bars: 9, kind: "bars" }),
		]);
		expect(stock.size).toBe(0);
		expect(ids({ ...NOTHING, cosmetics: stock })).toEqual([]);
	});

	test("until the Catalog answers every sold kind stands, never an earned one", () => {
		const shown = ids({ ...NOTHING, cosmetics: null });
		expect(shown).toContain("hat");
		expect(shown).toContain("paint");
		expect(shown).toContain("title");
		expect(shown).not.toContain("unusual");
		expect(shown).not.toContain("noisemaker");
		expect(shown).not.toContain("taunts");
	});

	test("Titles stand once the Catalog sells one, earned ones do not count", () => {
		const earned = item("title-a", "title", {
			how: "Win a run",
			kind: "earned",
		});
		const forBars = item("title-b", "title", { bars: 9, kind: "bars" });
		expect(ids({ ...NOTHING, cosmetics: cosmeticStock([earned]) })).toEqual([]);
		const stock = cosmeticStock([earned, forBars]);
		expect(stock.get("title")).toBe(1);
		expect(ids({ ...NOTHING, cosmetics: stock })).toEqual(["title"]);
	});

	test("Taunts only while the Catalog sells a taunt (R-03)", () => {
		const none = new Map<string, TauntSource>();
		const earnedOnly = new Map<string, TauntSource>([
			["taunt-schadenfreude", { how: "Win a run", kind: "earned" }],
		]);
		const sold = new Map<string, TauntSource>([
			["taunt-schadenfreude", { bars: 18, kind: "bars" }],
		]);
		expect(tauntStock(none)).toBe(0);
		expect(tauntStock(earnedOnly)).toBe(0);
		expect(tauntStock(sold)).toBe(1);
		expect(ids({ ...NOTHING, taunts: 0 })).not.toContain("taunts");
		expect(ids({ ...NOTHING, taunts: 1 })).toEqual(["taunts"]);
	});

	test("Spells while spellShelf stands, Mann Co. only with money stock", () => {
		const tabs = storeTabs({ ...NOTHING, spells: SOLD });
		expect(tabs.map((tab) => tab.id)).toEqual(["spells"]);
		expect(tabs[0]?.count).toBe(9);
		expect(ids({ ...NOTHING, spells: { count: 9, mode: "in-game" } })).toEqual([
			"spells",
		]);
		expect(ids({ ...NOTHING, money: true })).toEqual(["mann-co"]);
		expect(ids(NOTHING)).toEqual([]);
	});

	test("shelves keep the Loadout's order, Mann Co. last", () => {
		const stock = cosmeticStock([
			item("frame-a", "frame", { bars: 27, kind: "bars" }),
			item("hat-a", "hat", { bars: 9, kind: "bars" }),
		]);
		expect(
			ids({ cosmetics: stock, money: true, spells: SOLD, taunts: 1 })
		).toEqual(["hat", "taunts", "spells", "frame", "mann-co"]);
	});
});

describe("the Spells shelf: Buy on the web, the game's menu, or nothing", () => {
	const OPEN: PlayGate = { open: true, status: "ready" };
	const SHUT: PlayGate = { open: false, status: "ready" };
	const ASKING: PlayGate = { open: false, status: "loading" };
	const FAILED: PlayGate = { open: false, status: "error" };

	test("(a) web buying on: the shelf sells, whatever the gate says", () => {
		for (const gate of [OPEN, SHUT, ASKING, FAILED]) {
			expect(spellShelf({ entries: 9, gate, webBuying: true })).toEqual({
				count: 9,
				mode: "buy",
			});
		}
	});

	test("(a) web buying on with no spells listed: no shelf", () => {
		expect(spellShelf({ entries: 0, gate: OPEN, webBuying: true })).toBeNull();
	});

	test("(b) web buying off, servers open: prices and the game's menu", () => {
		expect(spellShelf({ entries: 9, gate: OPEN, webBuying: false })).toEqual({
			count: 9,
			mode: "in-game",
		});
	});

	test("(b) web buying off, servers open, no spells listed: no shelf", () => {
		expect(spellShelf({ entries: 0, gate: OPEN, webBuying: false })).toBeNull();
	});

	test("(c) web buying off, servers closed: no shelf", () => {
		expect(spellShelf({ entries: 9, gate: SHUT, webBuying: false })).toBeNull();
	});

	test("(c) web buying off while the gate is still asked: no shelf yet", () => {
		expect(
			spellShelf({ entries: 9, gate: ASKING, webBuying: false })
		).toBeNull();
		// Not even a stale `open` from a hook that has not answered.
		expect(
			spellShelf({
				entries: 9,
				gate: { open: true, status: "loading" },
				webBuying: false,
			})
		).toBeNull();
	});

	test("(c) web buying off and the gate failed: no shelf", () => {
		expect(
			spellShelf({ entries: 9, gate: FAILED, webBuying: false })
		).toBeNull();
		expect(
			spellShelf({
				entries: 9,
				gate: { open: true, status: "error" },
				webBuying: false,
			})
		).toBeNull();
	});

	test("the Store's tabs follow the shelf", () => {
		const tabsFor = (gate: PlayGate, webBuying: boolean) =>
			ids({ ...NOTHING, spells: spellShelf({ entries: 9, gate, webBuying }) });
		expect(tabsFor(SHUT, true)).toEqual(["spells"]);
		expect(tabsFor(OPEN, false)).toEqual(["spells"]);
		expect(tabsFor(SHUT, false)).toEqual([]);
		expect(tabsFor(ASKING, false)).toEqual([]);
		expect(tabsFor(FAILED, false)).toEqual([]);
	});
});
