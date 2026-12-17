import { describe, expect, test } from "bun:test";

import type { PlaylistEntry } from "@renown/game-data";
import { getPlaylistStates } from "@renown/game-data";

import {
	type BoardRow,
	boardRows,
	boardSides,
	DEFAULT_BOARD_PREFS,
	filterRows,
	parseBoardPrefs,
} from "./board-view";

// Issue #177: the mission picker filters Attack on Teufort missions by side.
// "All missions" leaves the board as it was; a side shows only the AOT
// missions of that side. Example data only: a fixed day of the schedule,
// with made-up sides on some of its missions.

const ROWS = boardRows(
	getPlaylistStates(new Date("2026-11-30T10:30:00.000Z")),
	[],
	new Set()
);
const MVM = ROWS.filter((row) => row.entry.aotSide === null);
if (MVM.length < 3) {
	throw new Error("The example day has too few Mann vs. Machine missions");
}

function withSide(row: BoardRow, aotSide: PlaylistEntry["aotSide"]): BoardRow {
	return {
		...row,
		entry: { ...row.entry, aotSide, id: `${row.entry.id}+${aotSide}` },
	};
}

const [first, second, third] = MVM as [BoardRow, BoardRow, BoardRow];
const DEFEND = withSide(first, "defend");
const ATTACK = withSide(second, "attack");
const MIXED = [DEFEND, ATTACK, third];
const ALL = { live: false, mode: "all", todo: false } as const;

const ids = (rows: readonly BoardRow[]) => rows.map((row) => row.entry.id);

describe("the side filter", () => {
	test("All missions, or no side at all, keeps every mission", () => {
		expect(ids(filterRows(MIXED, { ...ALL, side: "all" }))).toEqual(ids(MIXED));
		expect(ids(filterRows(MIXED, ALL))).toEqual(ids(MIXED));
	});

	test("a side keeps only the AOT missions of that side", () => {
		expect(ids(filterRows(MIXED, { ...ALL, side: "defend" }))).toEqual([
			DEFEND.entry.id,
		]);
		expect(ids(filterRows(MIXED, { ...ALL, side: "attack" }))).toEqual([
			ATTACK.entry.id,
		]);
		// A board of Mann vs. Machine missions alone has none of either side.
		expect(filterRows(MVM, { ...ALL, side: "defend" })).toEqual([]);
	});

	test("works on top of the other filters", () => {
		const other = MIXED.find((row) => row.playlist.id !== DEFEND.playlist.id)
			?.playlist.id;
		if (other) {
			expect(
				filterRows(MIXED, { ...ALL, mode: other, side: "defend" })
			).toEqual([]);
		}
		expect(
			ids(
				filterRows(MIXED, { ...ALL, map: DEFEND.entry.mapId, side: "defend" })
			)
		).toEqual([DEFEND.entry.id]);
	});

	test("offers the sides on the board, and the one picked", () => {
		expect(boardSides(MIXED, "all")).toEqual(["defend", "attack"]);
		expect(boardSides([DEFEND, third], "all")).toEqual(["defend"]);
		expect(boardSides(MVM, "all")).toEqual([]);
		// A side saved earlier stays on offer, so it can be changed back.
		expect(boardSides(MVM, "attack")).toEqual(["attack"]);
	});
});

describe("the saved side", () => {
	test("is All missions by default and for prefs saved before it", () => {
		expect(DEFAULT_BOARD_PREFS.side).toBe("all");
		expect(
			parseBoardPrefs(
				'{"live":true,"mode":"blitz","sort":"ending","todo":true}'
			)
		).toEqual({
			live: true,
			mode: "blitz",
			side: "all",
			sort: "ending",
			todo: true,
		});
	});

	test("reads a saved side, and anything else as All missions", () => {
		expect(parseBoardPrefs('{"side":"attack"}').side).toBe("attack");
		expect(parseBoardPrefs('{"side":"defend"}').side).toBe("defend");
		expect(parseBoardPrefs('{"side":"blu"}').side).toBe("all");
		expect(parseBoardPrefs('{"side":1}').side).toBe("all");
	});
});
