import { describe, expect, test } from "bun:test";

import {
	oldStatsHashHref,
	parseRecordsLocation,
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
