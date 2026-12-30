import { describe, expect, test } from "bun:test";

import {
	oldStatsHashHref,
	parseRecordsLocation,
	recordsHref,
	searchWithRegion,
	statsRedirectHref,
} from "./records-routes";

// Stats became part of Records on 12 Dec 2026: every old /stats address
// lands on the Records view that holds what it showed.

describe("the old Stats addresses", () => {
	test("/stats itself opens the hub, a level board its Leaderboards board", () => {
		expect(statsRedirectHref(new URLSearchParams())).toBe("/records");
		expect(
			statsRedirectHref(new URLSearchParams("board=class&class=pyro"))
		).toBe("/records?view=leaderboards&board=class&class=pyro");
		expect(
			statsRedirectHref(new URLSearchParams("view=maps&board=classes"))
		).toBe("/records?view=leaderboards&board=classes");
	});

	test("each old hash names its view on Records", () => {
		expect(oldStatsHashHref("#achievements")).toBe(
			"/records?view=achievements"
		);
		expect(oldStatsHashHref("#classes")).toBe("/records?view=classes");
		expect(oldStatsHashHref("#mvm")).toBe("/records?view=mvm");
		expect(oldStatsHashHref("#maps")).toBe("/records/map");
		expect(oldStatsHashHref("#records")).toBe("/records");
		expect(oldStatsHashHref("")).toBeNull();
		expect(oldStatsHashHref("#pass")).toBeNull();
	});

	test("the views they name are hub views", () => {
		for (const view of ["achievements", "classes", "leaderboards", "mvm"]) {
			const url = new URL(`/records?view=${view}`, "https://renown.tf");
			expect(parseRecordsLocation(url.pathname, url.search)).toMatchObject({
				kind: "hub",
				view,
			});
		}
	});
});

describe("Records > Modes", () => {
	function read(address: string) {
		const url = new URL(address, "https://renown.tf");
		return parseRecordsLocation(url.pathname, url.search);
	}

	test("the mode and span on screen survive the address", () => {
		for (const address of [
			"/records?view=modes",
			"/records?view=modes&mode=raid",
			"/records?view=modes&mode=expeditions&span=week",
		]) {
			expect(recordsHref(read(address))).toBe(address);
		}
	});

	test("all time is the default span, and other views carry no mode", () => {
		expect(recordsHref(read("/records?view=modes&span=all"))).toBe(
			"/records?view=modes"
		);
		const modes = read("/records?view=modes&mode=raid&span=week");
		if (modes.kind !== "hub") {
			throw new Error("the Modes view is a hub view");
		}
		expect(recordsHref({ ...modes, view: "gauntlet" })).toBe(
			"/records?view=gauntlet"
		);
		expect(read("/records?view=gauntlet&mode=raid")).not.toHaveProperty("mode");
	});
});

describe("the region of a board", () => {
	function read(address: string) {
		const url = new URL(address, "https://renown.tf");
		return parseRecordsLocation(url.pathname, url.search);
	}

	test("a picked region survives the address", () => {
		for (const address of [
			"/records?view=ranking&region=europe",
			"/records?view=ranking&period=s1&region=europe&page=2",
			"/records?view=mvm&region=sea",
			"/records?view=leaderboards&region=oceania",
			"/records/mvm_decoy_advanced?region=sea",
			"/records/mvm_decoy_advanced?track=blitz&region=sea&page=2",
		]) {
			expect(read(address)).toHaveProperty("region");
			expect(recordsHref(read(address))).toBe(address);
		}
	});

	test("an unknown region is every region, and other views carry none", () => {
		expect(read("/records?view=ranking&region=mars")).not.toHaveProperty(
			"region"
		);
		const ranking = read("/records?view=ranking&region=europe");
		if (ranking.kind !== "hub") {
			throw new Error("the Ranking view is a hub view");
		}
		expect(recordsHref({ ...ranking, view: "recent" })).toBe(
			"/records?view=recent"
		);
	});

	test("the Ranking keeps its page in the address, other views have none", () => {
		const second = read("/records?view=ranking&page=2");
		expect(second).toMatchObject({ page: 2, view: "ranking" });
		expect(recordsHref(second)).toBe("/records?view=ranking&page=2");
		if (second.kind !== "hub") {
			throw new Error("the Ranking view is a hub view");
		}
		expect(recordsHref({ ...second, page: 1 })).toBe("/records?view=ranking");
		expect(recordsHref({ ...second, view: "recent" })).toBe(
			"/records?view=recent"
		);
		expect(read("/records?view=ranking&page=none")).toMatchObject({ page: 1 });
		expect(read("/records?view=recent&page=2")).not.toHaveProperty("page");
	});

	test("another region starts on the first page and keeps the rest", () => {
		expect(
			searchWithRegion("?view=leaderboards&board=class&class=pyro", "sea")
		).toBe("?view=leaderboards&board=class&class=pyro&region=sea");
		expect(searchWithRegion("?region=sea&page=3", "europe")).toBe(
			"?region=europe"
		);
		expect(searchWithRegion("?region=sea", null)).toBe("");
	});
});
