import { describe, expect, test } from "bun:test";
import { Object3D } from "three";

import { showBodygroups } from "./merc-bodygroups";
import { dressFor, type TfClassCatalog } from "./merc-dress";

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
		expect(dress.groups).toEqual({});
	});

	test("the Gunslinger is the hand whatever is held", () => {
		const dress = dressFor(catalog, [
			{ defindex: 3, position: "melee", quality: 6 },
		]);
		expect(dress.groups).toEqual({ rightarm: 1 });
	});

	test("a cosmetic switches its groups", () => {
		const dress = dressFor(catalog, [
			{ defindex: 4, position: "head", quality: 6 },
		]);
		expect(dress.groups).toEqual({ hat: 1 });
	});
});
