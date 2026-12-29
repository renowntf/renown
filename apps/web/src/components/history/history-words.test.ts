import { describe, expect, test } from "bun:test";
import type { HistoryLine } from "@renown/game-data";

import {
	amountWords,
	heldWords,
	lineWords,
	linesByDay,
} from "./history-words";

// Example data only.

const line = (part: Partial<HistoryLine>): HistoryLine => ({
	amount: 1,
	at: "2026-12-20T10:00:00.000Z",
	id: "example",
	kind: "xp",
	name: "XP",
	reason: "Played on Decoy",
	source: "teufort-01",
	...part,
});

describe("a history line", () => {
	test("says what came in and what went out", () => {
		expect(amountWords(line({ amount: 1200 }))).toBe("+1,200 XP");
		expect(amountWords(line({ amount: -20, kind: "bars" }))).toBe(
			"\u221220 bars"
		);
		expect(amountWords(line({ amount: 1, kind: "bars" }))).toBe("+1 bar");
		expect(amountWords(line({ amount: -1, kind: "tokens" }))).toBe("\u22121");
		expect(heldWords(1, "items")).toBe("1 item");
	});

	test("is titled by its reason, or by the item", () => {
		expect(lineWords(line({}))).toEqual({
			about: "teufort-01",
			title: "Played on Decoy",
		});
		expect(
			lineWords(
				line({
					kind: "items",
					name: "Example Cap",
					reason: "Bought Example Cap",
					source: "Store",
				})
			)
		).toEqual({ about: "Bought Example Cap, Store", title: "Example Cap" });
	});

	test("says a reason that is also the source once", () => {
		const daily = { reason: "Daily duty", source: "Daily duty" };
		expect(lineWords(line(daily)).about).toBe("");
		expect(lineWords(line({ ...daily, kind: "items" })).about).toBe(
			"Daily duty"
		);
	});
});

test("lines stand under their day in the reader's zone", () => {
	const lines = [
		line({ at: "2026-12-20T23:30:00.000Z", id: "a" }),
		line({ at: "2026-12-20T22:30:00.000Z", id: "b" }),
		line({ at: "2026-12-19T12:00:00.000Z", id: "c" }),
	];
	const ids = (zone: string) =>
		linesByDay(lines, zone).map((day) => [
			day.day,
			day.lines.map((entry) => entry.id).join(),
		]);
	expect(ids("UTC")).toEqual([
		["20 Dec 2026", "a,b"],
		["19 Dec 2026", "c"],
	]);
	expect(ids("Europe/Berlin")).toEqual([
		["21 Dec 2026", "a"],
		["20 Dec 2026", "b"],
		["19 Dec 2026", "c"],
	]);
});
