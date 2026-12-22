import { describe, expect, test } from "bun:test";

import { zoneOptions, zonePlace } from "./zones";

describe("the time zones to pick from", () => {
	test("a zone goes by its place", () => {
		expect(zonePlace("Asia/Singapore")).toBe("Singapore");
		expect(zonePlace("America/New_York")).toBe("New York");
		expect(zonePlace("America/Indiana/Knox")).toBe("Knox, Indiana");
		expect(zonePlace("UTC")).toBe("UTC");
	});

	test("UTC leads, and each region's zones sit together", () => {
		const options = zoneOptions(null);
		expect(options[0]).toEqual({ label: "UTC", value: "UTC" });
		const groups = options.slice(1).map((option) => option.group);
		const runs = groups.filter((group, at) => group !== groups[at - 1]);
		expect(new Set(runs).size).toBe(runs.length);
		expect(new Set(options.map((option) => option.value)).size).toBe(
			options.length
		);
	});

	test("the saved zone is on the list by the name it was saved under", () => {
		const values = zoneOptions("Asia/Calcutta").map((option) => option.value);
		expect(values.filter((value) => value === "Asia/Calcutta")).toHaveLength(1);
	});
});
