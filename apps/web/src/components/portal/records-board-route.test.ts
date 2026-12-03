import { describe, expect, test } from "bun:test";

import { boardPath, fallbackTitle } from "./records-board-route";

// Example data only.
describe("records board route", () => {
	test("the board path carries the route and the page", () => {
		const path = boardPath(
			{
				category: "any",
				kind: "board",
				missionId: "mvm_decoy_advanced",
				page: 2,
				period: "all",
				track: "mission",
			},
			"all",
			25,
			25
		);
		expect(path).toBe(
			"/board?category=any&limit=25&missionId=mvm_decoy_advanced&offset=25&period=all&track=mission"
		);
	});

	test("a mission id with no title reads plainly", () => {
		expect(fallbackTitle("mvm_decoy_advanced-2")).toBe("decoy advanced 2");
	});
});
