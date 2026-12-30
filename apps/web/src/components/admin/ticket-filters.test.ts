import { describe, expect, test } from "bun:test";

import {
	filterQuery,
	NO_FILTERS,
	openingFilters,
	searchedEverywhere,
} from "./ticket-filters";

describe("The control room's ticket filters", () => {
	test("the first visit shows every ticket that is not closed", () => {
		expect(openingFilters("", null)).toEqual(NO_FILTERS);
		expect(filterQuery(NO_FILTERS)).toBe("");
	});

	test("the address holds the filters and gives them back", () => {
		const filters = { q: "1042", source: "site", status: "closed" } as const;
		const query = filterQuery(filters);
		expect(query).toBe("?status=closed&source=site&q=1042");
		expect(openingFilters(query, null)).toEqual(filters);
	});

	test("the chats the guide answered have a filter of their own", () => {
		const filters = { ...NO_FILTERS, status: "guided" } as const;
		expect(filterQuery(filters)).toBe("?status=guided");
		expect(openingFilters("?status=guided", null)).toEqual(filters);
	});

	test("the saved filters come back, but a link's own win whole", () => {
		const saved = "?status=closed&source=discord";
		expect(openingFilters("", saved)).toEqual({
			q: "",
			source: "discord",
			status: "closed",
		});
		expect(openingFilters("?q=1042", saved)).toEqual({
			...NO_FILTERS,
			q: "1042",
		});
	});

	test("a search under a filter can go on over every ticket", () => {
		const q = "76561198000000000";
		const everywhere = { q, source: "any", status: "all" } as const;
		expect(searchedEverywhere({ ...NO_FILTERS, q })).toEqual(everywhere);
		expect(searchedEverywhere({ q, source: "discord", status: "all" })).toEqual(
			everywhere
		);
		expect(searchedEverywhere(everywhere)).toBeNull();
		expect(searchedEverywhere({ ...NO_FILTERS, status: "closed" })).toBeNull();
	});

	test("words the API does not know are left out", () => {
		expect(openingFilters("?status=lost&source=fax", null)).toEqual(NO_FILTERS);
	});
});
