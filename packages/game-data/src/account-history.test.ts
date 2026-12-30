import { describe, expect, test } from "bun:test";

import { historyKind, historyWay, parseAccountHistory } from "./account-history";

// Example data only.

const LINE = {
	amount: -20,
	at: "2026-12-20T10:00:00.000Z",
	id: "1.example",
	kind: "bars",
	name: "Australium bars",
	reason: "Bought Example Cap",
	source: "Store",
};

describe("the account history's answer", () => {
	test("reads the lines, the totals and the next page", () => {
		const answer = {
			lines: [LINE],
			next: "1.2.example",
			since: "2026-12-30T00:00:00.000Z",
			totals: { bars: 12, items: 3, xp: 4500 },
		};
		expect(parseAccountHistory(answer)).toEqual({
			...answer,
			lines: [{ ...LINE, kind: "bars" }],
		});
	});

	test("leaves out a line it cannot read", () => {
		const parsed = parseAccountHistory({
			lines: [
				LINE,
				{ ...LINE, at: "soon" },
				{ ...LINE, kind: "dollars" },
				{ ...LINE, amount: "20" },
				null,
			],
		});
		expect(parsed?.lines.map((line) => line.id)).toEqual(["1.example"]);
		expect(parsed?.next).toBeNull();
		expect(parsed?.since).toBeNull();
		expect(parsed?.totals).toBeNull();
	});

	test("an answer without lines is none", () => {
		expect(parseAccountHistory({ error: "No" })).toBeNull();
		expect(parseAccountHistory(null)).toBeNull();
	});

	test("a filter that is not one picks everything", () => {
		expect(historyKind("items")).toBe("items");
		expect(historyKind("dollars")).toBeNull();
		expect(historyWay("spent")).toBe("spent");
		expect(historyWay(undefined)).toBeNull();
	});
});
