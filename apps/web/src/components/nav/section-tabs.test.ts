import { describe, expect, test } from "bun:test";

import {
	activeMoreTab,
	activeSection,
	type SectionTab,
	sameIds,
	splitSectionTabs,
} from "./section-tabs";

function tabs(...ids: string[]): SectionTab[] {
	return ids.map((id) => ({ icon: null, id, label: id }));
}

const idsOf = (list: readonly SectionTab[]) => list.map((tab) => tab.id);

describe("splitSectionTabs", () => {
	test("gives every tab a slot when they all fit, with no More", () => {
		const split = splitSectionTabs(tabs("a", "b", "c", "d", "e"));
		expect(idsOf(split.bar)).toEqual(["a", "b", "c", "d", "e"]);
		expect(split.more).toEqual([]);
	});

	test("keeps four slots and puts the rest behind More, in order", () => {
		const split = splitSectionTabs(tabs("a", "b", "c", "d", "e", "f", "g"));
		expect(idsOf(split.bar)).toEqual(["a", "b", "c", "d"]);
		expect(idsOf(split.more)).toEqual(["e", "f", "g"]);
	});

	test("follows the slot count it is given", () => {
		const split = splitSectionTabs(tabs("a", "b", "c", "d", "e"), 4);
		expect(idsOf(split.bar)).toEqual(["a", "b", "c"]);
		expect(idsOf(split.more)).toEqual(["d", "e"]);
	});

	test("never leaves More alone in the bar", () => {
		const split = splitSectionTabs(tabs("a", "b", "c"), 1);
		expect(idsOf(split.bar)).toEqual(["a"]);
		expect(idsOf(split.more)).toEqual(["b", "c"]);
	});

	test("loses no tab and repeats none", () => {
		const all = tabs("a", "b", "c", "d", "e", "f", "g", "h", "i");
		const { bar, more } = splitSectionTabs(all);
		expect([...idsOf(bar), ...idsOf(more)]).toEqual(idsOf(all));
	});
});

describe("activeMoreTab", () => {
	const more = tabs("e", "f");

	test("is the tab on screen when it is behind More", () => {
		expect(activeMoreTab(more, "f")?.id).toBe("f");
	});

	test("is null when the tab on screen has a slot, or none is known", () => {
		expect(activeMoreTab(more, "a")).toBeNull();
		expect(activeMoreTab(more, null)).toBeNull();
	});
});

describe("activeSection", () => {
	const tops = [
		{ id: "first", top: -900 },
		{ id: "second", top: -40 },
		{ id: "third", top: 500 },
	];

	test("is the last section whose top passed the reading line", () => {
		expect(activeSection(tops, 250)).toBe("second");
	});

	test("does not care about the order the tops come in", () => {
		expect(activeSection([...tops].reverse(), 250)).toBe("second");
	});

	test("is the first section while none has reached the line", () => {
		expect(
			activeSection(
				[
					{ id: "a", top: 400 },
					{ id: "b", top: 900 },
				],
				250
			)
		).toBe("a");
	});

	test("is the last section once the page is scrolled to its end", () => {
		expect(activeSection(tops, 250, true)).toBe("third");
	});

	test("is null when no section is on the page", () => {
		expect(activeSection([], 250)).toBeNull();
	});
});

describe("sameIds", () => {
	test("compares ids and their order", () => {
		expect(sameIds(["a", "b"], ["a", "b"])).toBe(true);
		expect(sameIds(["a", "b"], ["b", "a"])).toBe(false);
		expect(sameIds(["a"], ["a", "b"])).toBe(false);
	});
});
