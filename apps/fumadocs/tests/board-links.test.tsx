/// <reference types="bun" />
import { afterEach, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { BoardLinks, boardPagesFrom } from "../src/components/board-links";
import {
	BOARD_LINKS,
	BOARDS_GATE_URL,
	MAIN_SITE_LINKS,
	MAIN_SITE_URL,
} from "../src/lib/layout.shared";

// renown.tf's Records tab in the manual follows the main site's per-board
// gate: hidden until renown.tf says the page has a board with rows. Stats
// is part of Records since 12 Dec 2026, so an old answer's word for it
// opens nothing.

const realFetch = globalThis.fetch;
const BOARD_ADDRESS = /\/(stats|records)(\/|$)/;

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("the manual's links to the boards", () => {
	test("the always-shown tabs hold no board", () => {
		for (const link of MAIN_SITE_LINKS) {
			expect(link.href).not.toMatch(BOARD_ADDRESS);
		}
		expect(BOARD_LINKS.map((link) => [link.href, link.page])).toEqual([
			[`${MAIN_SITE_URL}/records`, "records"],
		]);
		expect(BOARDS_GATE_URL).toBe(`${MAIN_SITE_URL}/records-open.json`);
	});

	test("zero rows: neither page is open", () => {
		const closed = { records: false };
		for (const answer of [
			{ open: false, pages: { records: false, stats: false } },
			{ pages: { records: "true", stats: 1 } },
			{ open: true, pages: { records: false, stats: true } },
			// The old answer, one word for both: not enough on its own.
			{ open: true },
			{ pages: null },
			{},
			null,
			"x",
		]) {
			expect(boardPagesFrom(answer)).toEqual(closed);
		}
	});

	test("Records open: its tab", () => {
		expect(boardPagesFrom({ open: true, pages: { records: true } })).toEqual({
			records: true,
		});
	});

	test("the static HTML of the bar and the footer has no board link", () => {
		expect(renderToStaticMarkup(<BoardLinks />)).toBe("");
		expect(renderToStaticMarkup(<BoardLinks listItems />)).toBe("");
	});
});
