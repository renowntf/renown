import { describe, expect, test } from "bun:test";

import {
	cleanPing,
	cleanRegionPings,
	isServerRegionId,
	locationRegion,
	worstPing,
} from "../src/regions";

describe("region pings", () => {
	test("a reported ping is a whole ms from 1 to 2000", () => {
		expect(cleanPing(42)).toBe(42);
		expect(cleanPing(2000)).toBe(2000);
		expect(cleanPing(0)).toBeNull();
		expect(cleanPing(2001)).toBeNull();
		expect(cleanPing(12.5)).toBeNull();
		expect(cleanPing("40")).toBeNull();
	});

	test("a report keeps known regions only", () => {
		expect(
			cleanRegionPings({ "eu-central": 30, mars: 5, "us-east": 9000 })
		).toEqual({ "eu-central": 30, "us-east": null });
		expect(cleanRegionPings(null)).toBeNull();
		expect(cleanRegionPings([1, 2])).toBeNull();
	});

	test("the worst member's ping stands for the party", () => {
		const party = [
			{ "eu-central": 30, "us-east": 90 },
			{ "eu-central": 140, "us-east": null },
			null,
		];
		expect(worstPing(party, "eu-central")).toBe(140);
		expect(worstPing(party, "us-east")).toBe(90);
		expect(worstPing(party, "ap-southeast")).toBeNull();
	});

	test("a location belongs to its region", () => {
		expect(locationRegion("fsn1")).toBe("eu-central");
		expect(locationRegion("sin")).toBe("ap-southeast");
		expect(locationRegion("nowhere")).toBeNull();
		expect(isServerRegionId("us-west")).toBe(true);
		expect(isServerRegionId("hil")).toBe(false);
	});
});
