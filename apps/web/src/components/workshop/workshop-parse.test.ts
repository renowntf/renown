import { describe, expect, test } from "bun:test";
import { newPlayerMission } from "@renown/game-data";

import {
	parseOwnMission,
	parseOwnMissions,
	parseSharedMission,
} from "./workshop-parse";

// The API's answers about missions, checked before a page draws them.

const AT = "2026-12-01T12:00:00.000Z";
const mission = { ...newPlayerMission(), title: "Two Cities" };
const own = {
	id: "abcdefghij12",
	mission,
	revision: 3,
	shared: { at: AT, current: false },
	takenDown: null,
	updatedAt: AT,
};
const shared = {
	id: "abcdefghij12",
	maker: { name: "Example Gray", steamId: null },
	mission,
	sharedAt: AT,
};

describe("the maker's own missions", () => {
	test("one reads back as sent", () => {
		expect(parseOwnMission(own)).toEqual(own);
		const down = { ...own, takenDown: { at: AT, reason: "Copied." } };
		expect(parseOwnMission(down)).toEqual(down);
	});

	test("one that is not whole is none", () => {
		for (const broken of [
			null,
			"mission",
			{ ...own, id: "../account" },
			{ ...own, mission: { ...mission, map: "mvm_nowhere" } },
			{ ...own, revision: "3" },
			{ ...own, updatedAt: "yesterday" },
		]) {
			expect(parseOwnMission(broken)).toBeNull();
		}
	});

	test("a list keeps the whole ones; an answer without one is no list", () => {
		expect(parseOwnMissions({ missions: [own, { id: 1 }] })).toEqual([own]);
		expect(parseOwnMissions({ missions: [] })).toEqual([]);
		expect(parseOwnMissions({ error: "Too fast" })).toBeNull();
	});
});

describe("a shared mission", () => {
	test("reads back as sent, and nothing else comes along", () => {
		expect(parseSharedMission({ ...shared, owner: "user-1" })).toEqual(shared);
	});

	test("without a maker, a time or a known robot it is none", () => {
		expect(parseSharedMission({ ...shared, maker: null })).toBeNull();
		expect(parseSharedMission({ ...shared, sharedAt: 0 })).toBeNull();
		const waves = [
			{ currency: 0, squads: [{ ...mission.waves[0]?.squads[0], robot: "x" }] },
		];
		expect(
			parseSharedMission({ ...shared, mission: { ...mission, waves } })
		).toBeNull();
	});
});
