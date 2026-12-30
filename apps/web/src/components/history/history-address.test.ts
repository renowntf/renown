import { describe, expect, test } from "bun:test";

import {
	filterText,
	historyHref,
	historyPlace,
	isPlainPlace,
	keptFilter,
} from "./history-address";

const place = (query: string) => historyPlace(new URLSearchParams(query));

describe("the address of an account history", () => {
	test("holds the filter and the page, and reads them back", () => {
		const picked = {
			before: "1796126400000.3.example:1",
			kind: "bars",
			way: "spent",
		} as const;
		const href = historyHref("/account/history", picked);
		expect(place(href.split("?")[1] ?? "")).toEqual(picked);
	});

	test("without a filter is the plain page", () => {
		expect(historyHref("/account/history", place(""))).toBe("/account/history");
		expect(isPlainPlace(place(""))).toBe(true);
		expect(isPlainPlace(place("kind=xp"))).toBe(false);
	});

	test("keeps the merc staff look at", () => {
		expect(
			historyHref(
				"/admin/players/history?player=76561198000009001",
				place("kind=xp")
			)
		).toBe("/admin/players/history?player=76561198000009001&kind=xp");
	});

	test("a filter that is not one shows everything", () => {
		expect(place("kind=dollars&way=up")).toEqual({
			before: null,
			kind: null,
			way: null,
		});
	});

	test("the kept filter comes back", () => {
		const filter = { kind: "tokens", way: "gained" } as const;
		expect(keptFilter(filterText(filter))).toEqual(filter);
		expect(keptFilter(null)).toEqual({ kind: null, way: null });
		expect(keptFilter("dollars.up")).toEqual({ kind: null, way: null });
	});
});
