import { describe, expect, test } from "bun:test";

import { printedChapters } from "./collector-book-helpers";
import type { BookChapter, BookItem } from "./collector-book-types";

// R-06: the Collector's Book shows only chapters with items. A chapter with
// none (a Catalog shelf that is empty or has not answered) is not printed,
// and nothing is stamped "Coming later".

const ITEM = {
	how: "Clear a mission.",
	id: "medal-1",
	kind: "Medal",
	label: "First clear",
	number: 1,
	owned: false,
	points: 1,
} as BookItem;

function chapter(id: string, items: readonly BookItem[]): BookChapter {
	return {
		blurb: "",
		id,
		label: id,
		sets: [{ id: `${id}-set`, items, title: id }],
	} as BookChapter;
}

describe("printed chapters", () => {
	test("a chapter with no items is not shown", () => {
		const shown = printedChapters([
			chapter("medals", [ITEM]),
			chapter("hats", []),
			null,
			chapter("tokens", [ITEM]),
		]);
		expect(shown.map((entry) => entry.id)).toEqual(["medals", "tokens"]);
	});
});
