import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { fitName } from "./lineup-name-fit";

// fitName measures line boxes the browser lays out. Here a fake name holds
// the line boxes it would get at each fit, and document.createRange hands
// back the ones for the fit it wears at that moment.

type Fit = "full" | "step" | "smaller" | "cut";
interface Line {
	left: number;
	right: number;
	top: number;
}

const LINE = 16;
const WIDTH = 200;

/** Line boxes of a name: one right edge per line, top to bottom. */
function rows(...rights: number[]): Line[] {
	return rights.map((right, i) => ({ left: 0, right, top: i * LINE }));
}

function fakeName(name: string, layout: Record<Fit, Line[]>) {
	const text = {
		dataset: {} as DOMStringMap,
		getBoundingClientRect: () => ({
			bottom: 2 * LINE,
			left: 0,
			right: WIDTH,
			top: 0,
		}),
		removeAttribute(attr: string) {
			if (attr === "title") {
				text.title = "";
			}
		},
		textContent: name,
		title: "",
	};
	const box = { querySelector: () => text } as unknown as HTMLElement;
	const lines = () => layout[(text.dataset.fit as Fit | undefined) ?? "full"];
	return { box, lines, text };
}

let shown: () => Line[] = () => [];
const realDocument = globalThis.document;

beforeEach(() => {
	globalThis.document = {
		createRange: () => ({
			getClientRects: () => shown(),
			selectNodeContents() {
				// The fake name's lines do not depend on what the range holds.
			},
		}),
	} as unknown as Document;
});

afterEach(() => {
	globalThis.document = realDocument;
});

function fit(name: string, layout: Record<Fit, Line[]>) {
	const fake = fakeName(name, layout);
	shown = fake.lines;
	fitName(fake.box);
	return fake.text;
}

describe("a merc's name on a squad tag or plate", () => {
	test("a name that fits on two lines keeps its full size", () => {
		const text = fit("Mister Pootis Sandvich", {
			cut: rows(120, 80),
			full: rows(190, 120),
			smaller: rows(150, 100),
			step: rows(170, 110),
		});
		expect(text.dataset.fit).toBeUndefined();
		expect(text.title).toBe("");
	});

	test("a word wider than the tag steps the type down until it fits", () => {
		const text = fit("Kritzkrieggeneralissimo", {
			cut: rows(190),
			full: rows(230),
			smaller: rows(190),
			step: rows(205),
		});
		expect(text.dataset.fit).toBe("smaller");
		expect(text.title).toBe("");
	});

	test("a name that needs a third line steps down until two lines hold it", () => {
		const text = fit("Sergeant Fluffybottoms the Magnificent", {
			cut: rows(195, 150),
			full: rows(180, 190, 90),
			smaller: rows(195, 150),
			step: rows(190, 185, 30),
		});
		expect(text.dataset.fit).toBe("smaller");
		expect(text.title).toBe("");
	});

	test("a name still past two lines at the smallest size ends in dots, whole in its title", () => {
		const name = "Sergeant Fluffybottoms the Magnificent Destroyer of Robots";
		const text = fit(name, {
			cut: rows(190, 195, 120),
			full: rows(180, 190, 195, 60),
			smaller: rows(190, 195, 120),
			step: rows(195, 190, 170),
		});
		expect(text.dataset.fit).toBe("cut");
		expect(text.title).toBe(name);
	});

	test("a name measured again from full size drops a fit it no longer needs", () => {
		const layout = {
			cut: rows(190, 195, 120),
			full: rows(180, 190, 195),
			smaller: rows(190, 195, 120),
			step: rows(195, 190, 170),
		};
		const fake = fakeName("Sergeant Fluffybottoms the Magnificent", layout);
		shown = fake.lines;
		fitName(fake.box);
		expect(fake.text.dataset.fit).toBe("cut");
		layout.full = rows(180, 150);
		fitName(fake.box);
		expect(fake.text.dataset.fit).toBeUndefined();
		expect(fake.text.title).toBe("");
	});
});
