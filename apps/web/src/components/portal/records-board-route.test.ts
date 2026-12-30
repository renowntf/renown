import { describe, expect, test } from "bun:test";

import { AOT_ROUTES, MVM_MISSIONS, WORKSHOP_MISSIONS } from "@renown/game-data";

import { TIMED } from "../board-screens-fakes";
import { timerMissionId } from "../records-routes";
import {
	boardChoices,
	boardPath,
	fallbackTitle,
	lastPageInstead,
	pastSeasonOf,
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

	test("a link to a season that is over keeps that season", () => {
		const asked = {
			category: "any",
			kind: "board",
			missionId: "mvm_mannworks_adv",
			page: 1,
			period: "season-1",
			track: "mission",
		} as const;
		const picks = (...periods: string[]) => ({
			boards: periods.map((period) => ({ category: "any" as const, period })),
		});
		const { missions } = TIMED;
		const past = boardChoices(
			asked,
			missions,
			picks("all", "season-2", "season-1"),
			"season-2"
		);
		expect(past?.route).toEqual(asked);
		expect(past?.periods).toEqual(["all", "season-2", "season-1"]);
		// A season without a time still lands on all time, and an address
		// that names no earlier season offers none.
		expect(
			boardChoices(asked, missions, picks("all"), "season-2")?.route.period
		).toBe("all");
		expect(
			boardChoices(
				{ ...asked, period: "all" },
				missions,
				picks("all", "season-2", "season-1"),
				"season-2"
			)?.periods
		).toEqual(["all", "season-2"]);
		expect(pastSeasonOf("season-2", "season-2")).toBeNull();
		expect(pastSeasonOf("all", "season-2")).toBeNull();
	});

	test("a mission id the data lacks reads plainly", () => {
		expect(fallbackTitle("mvm_decoy_advanced-9")).toBe("decoy advanced 9");
	});
});
