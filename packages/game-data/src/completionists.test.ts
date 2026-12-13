import { describe, expect, test } from "bun:test";

import {
	type MercClears,
	parseCompletionists,
	rankCompletionists,
} from "./completionists";

// The Completionists board's order and the site's reading of the answer.
// Example data only: the mercs and times are made up.

const T = Date.parse("2026-12-08T00:00:00.000Z");

function merc(n: number, clears: readonly number[]): MercClears {
	return {
		clearedAt: new Map(clears.map((at, index) => [`missions:m${index}`, at])),
		displayName: `Merc ${n}`,
		steamId: `765611980000000${String(n).padStart(2, "0")}`,
	};
}

describe("rankCompletionists", () => {
	test("the most cleared first, then the earliest last clear", () => {
		const rows = rankCompletionists(
			[
				merc(1, [T, T + 5000]),
				merc(2, [T, T + 1000, T + 9000]),
				merc(3, [T + 2000, T + 3000]),
				merc(4, []),
			],
			3
		);
		expect(rows.map((row) => [row.rank, row.displayName, row.cleared])).toEqual(
			[
				[1, "Merc 2", 3],
				[2, "Merc 3", 2],
				[3, "Merc 1", 2],
			]
		);
		expect(rows.map((row) => row.full)).toEqual([true, false, false]);
		expect(rows[0]?.lastClearAt).toBe(new Date(T + 9000).toISOString());
	});

	test("a tie to the millisecond keeps the Steam id order, and the limit holds", () => {
		const rows = rankCompletionists([merc(9, [T]), merc(8, [T])], 4, 1);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.displayName).toBe("Merc 8");
		expect(rows[0]?.full).toBe(false);
	});
});

describe("parseCompletionists", () => {
	const row = {
		cleared: 2,
		displayName: "Merc 1",
		full: false,
		lastClearAt: new Date(T).toISOString(),
		rank: 1,
		steamId: "76561198000000001",
	};

	test("reads an answer and leaves out a row that is not one", () => {
		const answer = parseCompletionists({
			generatedAt: new Date(T).toISOString(),
			rows: [row, { ...row, cleared: 0 }, { ...row, steamId: 7 }, null],
			total: 4,
		});
		expect(answer?.total).toBe(4);
		expect(answer?.rows).toEqual([row]);
	});

	test("a full clear needs every mission in rotation", () => {
		const answer = parseCompletionists({
			generatedAt: new Date(T).toISOString(),
			rows: [{ ...row, cleared: 2, full: true }],
			total: 3,
		});
		expect(answer?.rows[0]?.full).toBe(false);
	});

	test("null for what is no answer", () => {
		expect(parseCompletionists(null)).toBeNull();
		expect(parseCompletionists({ rows: [], total: 1 })).toBeNull();
		expect(
			parseCompletionists({ generatedAt: "x", rows: "no", total: 1 })
		).toBeNull();
	});
});
