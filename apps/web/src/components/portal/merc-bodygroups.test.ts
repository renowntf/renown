import { describe, expect, test } from "bun:test";
import { Object3D } from "three";

import { showBodygroups, wearBodygroups } from "./merc-bodygroups";
import type { TfClassCatalog } from "./merc-dress";
import { dressFor } from "./merc-outfit";

/** A model as pipeline.py writes it: each part names its group and choice. */
function model(...parts: [group: string, choice: number][]) {
	const root = new Object3D();
	const made = parts.map(([group, choice]) => {
		const part = new Object3D();
		part.name = `${group}/${choice}`;
		part.userData = { bodygroup: group, choice };
		root.add(part);
		return part;
	});
	return { made, root };
}

const shown = (parts: Object3D[]) =>
	parts.filter((part) => part.visible).map((part) => part.name);

describe("body groups: one choice of each part", () => {
	test("stock shows choice 0 only, so the Heavy has one pair of hands", () => {
		const heavy = model(["heavy", 0], ["hands", 0], ["hands", 2]);
		showBodygroups(heavy.root);
		expect(shown(heavy.made)).toEqual(["heavy/0", "hands/0"]);
	});

	test("an item's choice is shown in place of choice 0", () => {
		const engineer = model(["rightarm", 0], ["rightarm", 1]);
		showBodygroups(engineer.root, { rightarm: 1 });
		expect(shown(engineer.made)).toEqual(["rightarm/1"]);
	});

	test("a choice the model has no part for hides the group", () => {
		const heavy = model(["hands", 0], ["hands", 2], ["hat", 0]);
		showBodygroups(heavy.root, { hands: 1, hat: 1 });
		expect(shown(heavy.made)).toEqual([]);
	});

	test("group names match whatever their case", () => {
		const spy = model(["spyMask", 0], ["spyMask", 1]);
		showBodygroups(spy.root, { spymask: 1 });
		expect(shown(spy.made)).toEqual(["spyMask/1"]);
	});

	test("answers what it switched, to switch back", () => {
		const heavy = model(["hands", 0], ["hands", 2]);
		showBodygroups(heavy.root);
		const switched = showBodygroups(heavy.root, { hands: 2 });
		expect(switched.map((part) => part.name)).toEqual(["hands/0", "hands/2"]);
		for (const part of switched) {
			part.visible = !part.visible;
		}
		expect(shown(heavy.made)).toEqual(["hands/0"]);
	});
});

describe("body groups of the items worn", () => {
	test("an item worn switches its groups; taken off, stock comes back", () => {
		const soldier = model(["soldier", 0], ["hat", 0]);
		showBodygroups(soldier.root);
		const off = wearBodygroups(soldier.root, { hat: 1 });
		expect(shown(soldier.made)).toEqual(["soldier/0"]);
		off();
		expect(shown(soldier.made)).toEqual(["soldier/0", "hat/0"]);
	});

	test("two items hide one group: taking one off keeps it hidden", () => {
		const pyro = model(["pyro", 0], ["head", 0], ["hat", 0]);
		showBodygroups(pyro.root);
		const mask = wearBodygroups(pyro.root, { hat: 1, head: 1 });
		const hat = wearBodygroups(pyro.root, { hat: 1 });
		mask();
		expect(shown(pyro.made)).toEqual(["pyro/0", "head/0"]);
		hat();
		expect(shown(pyro.made)).toEqual(["pyro/0", "head/0", "hat/0"]);
	});

	test("the highest choice wins while both are worn", () => {
		const heavy = model(["hands", 0], ["hands", 1], ["hands", 2]);
		showBodygroups(heavy.root);
		const gloves = wearBodygroups(heavy.root, { hands: 2 });
		const mitts = wearBodygroups(heavy.root, { hands: 1 });
		expect(shown(heavy.made)).toEqual(["hands/2"]);
		gloves();
		expect(shown(heavy.made)).toEqual(["hands/1"]);
		mitts();
		expect(shown(heavy.made)).toEqual(["hands/0"]);
	});

	test("taking one item off twice leaves the other's groups alone", () => {
		const soldier = model(["hat", 0], ["grenades", 0]);
		showBodygroups(soldier.root);
		const helm = wearBodygroups(soldier.root, { hat: 1 });
		wearBodygroups(soldier.root, { grenades: 1 });
		helm();
		helm();
		expect(shown(soldier.made)).toEqual(["hat/0"]);
	});

	test("an item that asks for no choice switches nothing", () => {
		const scout = model(["hat", 0], ["hat", 1]);
		showBodygroups(scout.root);
		const off = wearBodygroups(scout.root, { hat: 0 });
		expect(shown(scout.made)).toEqual(["hat/0"]);
		off();
		expect(shown(scout.made)).toEqual(["hat/0"]);
	});
});

describe("which choices a loadout asks for", () => {
	const catalog: TfClassCatalog = {
		class: "example",
		items: {
			"1": { m: "gun", n: "Example gun", s: "primary" },
			"2": { b: { hands: 1 }, m: "gloves", n: "Example gloves", s: "melee" },
			"3": { b: { rightarm: 1 }, n: "Example Gunslinger", s: "melee" },
			"4": { b: { hat: 1 }, m: "hat", n: "Example hat", s: "cosmetic" },
		},
		stock: { primary: 1 },
		v: 1,
	};

	test("gloves left in the pack keep the hands on", () => {
		const dress = dressFor(catalog, [
			{ defindex: 2, position: "melee", quality: 6 },
		]);
		expect(dress.held).toBe("primary");
		expect(dress.bodyOnly).toEqual({});
		expect(dress.parts.map((part) => part.model)).toEqual(["gun"]);
	});

	test("the Gunslinger is the hand whatever is held", () => {
		const dress = dressFor(catalog, [
			{ defindex: 3, position: "melee", quality: 6 },
		]);
		expect(dress.bodyOnly).toEqual({ rightarm: 1 });
	});

	test("a cosmetic's groups go with its model, to switch once it is on", () => {
		const dress = dressFor(catalog, [
			{ defindex: 4, position: "head", quality: 6 },
		]);
		expect(dress.bodyOnly).toEqual({});
		expect(dress.parts.find((part) => part.model === "hat")?.groups).toEqual({
			hat: 1,
		});
	});
});
