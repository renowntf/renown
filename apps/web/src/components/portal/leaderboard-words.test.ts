import { describe, expect, test } from "bun:test";

import { noRowsWords } from "./leaderboard-words";

const ROW = { displayName: "Merc One", rank: 1, unit: "XP", value: 1200 };

describe("the words in place of a leaderboard's rows", () => {
	test("a search that finds no row says how far it looks", () => {
		const search = { board: [ROW], found: 0, search: "sniper" } as const;
		// The merc can exist and stand 51st, so never "no merc by that name".
		expect(noRowsWords({ ...search, status: "ready" })?.title).toBe(
			"Not in the top 50"
		);
		expect(noRowsWords({ ...search, found: 1, status: "ready" })).toBeNull();
	});

	test("a search of boards that are not there says so", () => {
		const search = { board: undefined, found: 0, search: "merc" } as const;
		expect(noRowsWords({ ...search, status: "loading" })?.title).toBe(
			"The boards are loading"
		);
		expect(noRowsWords({ ...search, status: "failed" })?.title).toBe(
			"The boards did not load"
		);
	});

	test("with no search only a board that did not load has words", () => {
		const open = { found: 0, search: "" } as const;
		expect(
			noRowsWords({ ...open, board: undefined, status: "failed" })?.title
		).toBe("The boards did not load");
		expect(
			noRowsWords({ ...open, board: undefined, status: "loading" })
		).toBeNull();
		// Another board of the region failed; this one has its answer.
		expect(noRowsWords({ ...open, board: [ROW], status: "failed" })).toBeNull();
		expect(noRowsWords({ ...open, board: [], status: "ready" })).toBeNull();
	});
});
