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

// renown.tf's Stats and Records tabs in the manual follow the main site's
// per-board gate: each hidden until renown.tf says its page has a board
// with rows.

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
			[`${MAIN_SITE_URL}/stats`, "stats"],
			[`${MAIN_SITE_URL}/records`, "records"],
		]);
		expect(BOARDS_GATE_URL).toBe(`${MAIN_SITE_URL}/records-open.json`);
	});

	test("zero rows: neither page is open", () => {
		const closed = { records: false, stats: false };
		for (const answer of [
			{ open: false, pages: { records: false, stats: false } },
			{ pages: { records: "true", stats: 1 } },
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

	test("one page open: only that page's tab", () => {
		expect(
			boardPagesFrom({ open: true, pages: { records: true, stats: false } })
		).toEqual({ records: true, stats: false });
		expect(
			boardPagesFrom({ open: true, pages: { records: false, stats: true } })
		).toEqual({ records: false, stats: true });
		expect(
			boardPagesFrom({ open: true, pages: { records: true, stats: true } })
		).toEqual({ records: true, stats: true });
	});

	test("the static HTML of the bar and the footer has no board link", () => {
		expect(renderToStaticMarkup(<BoardLinks />)).toBe("");
		expect(renderToStaticMarkup(<BoardLinks listItems />)).toBe("");
	});
});
