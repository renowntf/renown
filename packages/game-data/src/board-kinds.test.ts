import { describe, expect, test } from "bun:test";

import {
	anyPageOpen,
	BOARD_KIND_IDS,
	BOARD_KINDS,
	BOARD_PAGES,
	type BoardKindId,
	type BoardKinds,
	isCatalogPage,
	isEntityPage,
	kindsOfPage,
	MERC_PAGE,
	NO_BOARD_KINDS,
	pageOpen,
} from "./board-kinds";
import { boardPlaceOf } from "./board-pages";
import { boardKindsFrom } from "./records-gate";

// The page rule is read from the one list of kinds: a page is open while any
// of its kinds has a row, and closed with zero rows everywhere; a merc's own
// page and the pages of game data (the hub and the maps) always stand.

function only(kind: BoardKindId): BoardKinds {
	return { ...NO_BOARD_KINDS, [kind]: true };
}

describe("the kinds of board data", () => {
	test("every kind has an id, a source and a page", () => {
		expect(new Set(BOARD_KIND_IDS).size).toBe(BOARD_KINDS.length);
		for (const kind of BOARD_KINDS) {
			expect(kind.source.length).toBeGreaterThan(0);
			expect(kind.pages.length).toBeGreaterThan(0);
		}
		// Every page but a merc's own is filled by some kind.
		for (const page of BOARD_PAGES) {
			expect(kindsOfPage(page).length > 0).toBe(page !== MERC_PAGE);
		}
	});

	test("zero rows: every page is closed but a merc's own and the maps", () => {
		for (const page of BOARD_PAGES) {
			expect([page, pageOpen(page, NO_BOARD_KINDS)]).toEqual([
				page,
				page === MERC_PAGE || isCatalogPage(page),
			]);
		}
		// The hub always holds the wall of maps.
		expect(anyPageOpen(NO_BOARD_KINDS)).toBe(true);
	});

	test("one row of a kind opens exactly the pages of that kind", () => {
		for (const kind of BOARD_KINDS) {
			const kinds = only(kind.id);
			// The old single word: every kind fills a page, so each opens it.
			expect(anyPageOpen(kinds)).toBe(true);
			for (const page of BOARD_PAGES) {
				expect(pageOpen(page, kinds)).toBe(
					page === MERC_PAGE ||
						isCatalogPage(page) ||
						(kind.pages as readonly string[]).includes(page)
				);
			}
		}
	});

	test("the pages as the owner set them", () => {
		// The hub holds every board since Stats folded into it (12 Dec 2026).
		expect([...kindsOfPage("records")].sort() as string[]).toEqual(
			[...BOARD_KIND_IDS].sort()
		);
		expect(kindsOfPage("recordsMaps")).toEqual(["runs"]);
		expect(kindsOfPage("recordsMap")).toEqual(["runs"]);
		expect(kindsOfPage("recordsMission")).toEqual(["timer"]);
		expect(kindsOfPage("recordsPlayer")).toEqual([]);
		expect(kindsOfPage("recordsRun")).toEqual(["timer"]);
		expect(BOARD_PAGES.filter(isEntityPage)).toEqual([
			"recordsMap",
			"recordsMission",
			"recordsPlayer",
			"recordsRun",
		]);
	});
});

describe("the gate's answer", () => {
	test("each kind opens only on an explicit true", () => {
		expect(boardKindsFrom({ kinds: { timer: true } })).toEqual(only("timer"));
		for (const answer of [
			{ kinds: { timer: "true" } },
			{ kinds: { timer: 1 } },
			{ kinds: null },
			{ open: true },
			null,
			"kinds",
		]) {
			expect(boardKindsFrom(answer)).toEqual(NO_BOARD_KINDS);
		}
	});
});

describe("the board page of an address", () => {
	test("every page, its share image and its thing", () => {
		const cases: [string, ReturnType<typeof boardPlaceOf>][] = [
			["/records", { entity: null, page: "records" }],
			["/records/opengraph-image", { entity: null, page: "records" }],
			["/records/map", { entity: null, page: "recordsMaps" }],
			[
				"/records/map/mvm_mannworks",
				{ entity: "mvm_mannworks", page: "recordsMap" },
			],
			[
				"/records/map/mvm_mannworks/opengraph-image-1a2b3c",
				{ entity: "mvm_mannworks", page: "recordsMap" },
			],
			[
				"/records/mvm_rottenburg_adv1",
				{ entity: "mvm_rottenburg_adv1", page: "recordsMission" },
			],
			[
				"/records/player/76561198000000000",
				{ entity: "76561198000000000", page: "recordsPlayer" },
			],
			[
				"/records/run/srv1%3Ar1/twitter-image",
				{ entity: "srv1:r1", page: "recordsRun" },
			],
		];
		for (const [path, place] of cases) {
			expect(boardPlaceOf(path)).toEqual(place);
		}
	});

	test("anything else is no board page", () => {
		for (const path of [
			"/",
			"/play",
			"/stats",
			"/stats/opengraph-image",
			"/statsx",
			"/stats/extra",
			"/records/player",
			"/records/run",
			"/records/map/a/b",
			"/records/a/b",
			"/docs/stats",
		]) {
			expect(boardPlaceOf(path)).toBeNull();
		}
	});
});
