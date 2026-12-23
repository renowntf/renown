import { describe, expect, test } from "bun:test";

import { recordsChunks } from "./records-ahead";

// Which chunks a page opened at an address asks for at once. A screen whose
// chunk is not here still opens; it only waits for the shared one first.

const count = (pathname: string) => recordsChunks(pathname).length;

describe("the chunks a records address starts with", () => {
	test("a mission, a run, a merc and a map: the shared one and their own", () => {
		expect(count("/records/mvm_decoy_intermediate")).toBe(2);
		expect(count("/records/run/eu-1:abc")).toBe(2);
		expect(count("/records/player/76561198000000000")).toBe(2);
		expect(count("/records/map/mvm_decoy")).toBe(2);
		expect(count("/records/constructor")).toBe(2);
	});

	test("the wall of maps: the shared one alone", () => {
		expect(count("/records/map")).toBe(1);
	});

	test("the hub, whose chunk the page links itself, and other pages: none", () => {
		for (const path of ["/", "/records", "/records/", "/contracts"]) {
			expect(count(path)).toBe(0);
		}
	});
});
