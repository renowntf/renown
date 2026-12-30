import { describe, expect, test } from "bun:test";

import { AOT_ROUTES, MVM_MISSIONS, WORKSHOP_MISSIONS } from "@renown/game-data";

import { timerMissionId } from "../records-routes";
import {
	boardPath,
	fallbackTitle,
	lastPageInstead,
} from "./records-board-route";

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

	test("only an answer from past the end names the last page", () => {
		expect(lastPageInstead({ rows: [], total: 26 })).toBe(2);
		expect(lastPageInstead({ rows: [], total: 25 })).toBe(1);
		expect(lastPageInstead({ rows: [], total: 0 })).toBeNull();
		expect(lastPageInstead(null)).toBeNull();
	});

	test("a page far past the end is still one the API answers", () => {
		const path = boardPath(
			{
				category: "any",
				kind: "board",
				missionId: "mvm_decoy_advanced",
				page: 999_999,
				period: "all",
				track: "mission",
			},
			"all",
			24_999_950,
			25
		);
		expect(path).toContain("&offset=100000&");
	});

	test("a known mission with no runs is headed by its own name", () => {
		expect(fallbackTitle("koth_viaduct_exp_cataclysm")).toBe("Cataclysm");
		for (const mission of [...MVM_MISSIONS, ...WORKSHOP_MISSIONS]) {
			expect(fallbackTitle(timerMissionId(mission.popfile))).toBe(mission.name);
		}
		for (const route of AOT_ROUTES) {
			expect(fallbackTitle(timerMissionId(route.popfile))).toBe(route.label);
		}
	});

	test("a mission id the data lacks reads plainly", () => {
		expect(fallbackTitle("mvm_decoy_advanced-9")).toBe("decoy advanced 9");
	});
});
