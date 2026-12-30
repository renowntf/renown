import { describe, expect, test } from "bun:test";

import {
	DEFAULT_TUNABLES,
	ELITE_XP,
	ELITE_XP_MAX,
	type EliteXpRun,
	effectiveTunables,
	eliteXpForRun,
	eliteXpForTime,
	missionWavePars,
	pluginTunables,
	routeFiveStarSeconds,
} from "../src/index";
import { PLAY_XP } from "../src/tunables-sections-play";

// Example data only: the mercs and the runs are made up.

const MISSION = "mvm_decoy";
const WAVES = 8;
const SQUAD = 2;
const pars = missionWavePars(MISSION, SQUAD) ?? [];
const OWN = pars.reduce((total, par) => total + par, 0);

function runOf(savedSeconds: number, fields: Partial<EliteXpRun> = {}) {
	return {
		durationMs: (OWN - savedSeconds) * 1000,
		fiveStarSeconds: OWN,
		missionId: MISSION,
		splitsMs: Array.from({ length: WAVES }, (_, index) => index + 1),
		squad: Array.from({ length: SQUAD }, () => ({})),
		startWave: 1,
		...fields,
	} satisfies EliteXpRun;
}

describe("Elite XP for a time", () => {
	test("pays for each whole second under five stars", () => {
		expect(eliteXpForTime(480_000, 600, ELITE_XP)).toEqual({
			fiveStarSeconds: 600,
			secondsSaved: 120,
			xp: 240,
		});
		expect(eliteXpForTime(480_001, 600, ELITE_XP)?.secondsSaved).toBe(119);
	});

	test("pays nothing at five stars or slower", () => {
		expect(eliteXpForTime(600_000, 600, ELITE_XP)).toBeNull();
		expect(eliteXpForTime(599_500, 600, ELITE_XP)).toBeNull();
		expect(eliteXpForTime(700_000, 600, ELITE_XP)).toBeNull();
		expect(eliteXpForTime(0, 600, ELITE_XP)).toBeNull();
	});

	test("stops at the limit, and at what a game server takes", () => {
		expect(eliteXpForTime(60_000, 600, ELITE_XP)?.xp).toBe(ELITE_XP.limit);
		const high = { limit: 9000, perSecond: 5 };
		expect(eliteXpForTime(60_000, 6000, high)?.xp).toBe(ELITE_XP_MAX);
	});

	test("a rate or a limit of zero turns it off", () => {
		expect(eliteXpForTime(1000, 600, { limit: 500, perSecond: 0 })).toBeNull();
		expect(eliteXpForTime(1000, 600, { limit: 0, perSecond: 2 })).toBeNull();
	});
});

describe("Elite XP for a run", () => {
	test("the five-star time is the sum of the wave pars", () => {
		expect(pars).toHaveLength(WAVES);
		expect(routeFiveStarSeconds(runOf(0))).toBe(OWN);
	});

	test("a Blitz run is held to the waves it played", () => {
		const blitz = runOf(0, { splitsMs: [1, 2, 3], startWave: 6 });
		expect(routeFiveStarSeconds(blitz)).toBe(
			pars.slice(5).reduce((total, par) => total + par, 0)
		);
		expect(routeFiveStarSeconds({ ...blitz, startWave: 7 })).toBeNull();
	});

	test("the shorter of the two five-star times counts", () => {
		expect(eliteXpForRun(runOf(50), ELITE_XP)?.xp).toBe(100);
		const inflated = runOf(50, { fiveStarSeconds: OWN + 3000 });
		expect(eliteXpForRun(inflated, ELITE_XP)?.xp).toBe(100);
		const shorter = runOf(50, { fiveStarSeconds: OWN - 20 });
		expect(eliteXpForRun(shorter, ELITE_XP)).toEqual({
			fiveStarSeconds: OWN - 20,
			secondsSaved: 30,
			xp: 60,
		});
	});

	test("pays nothing without both times, or for a run that does not count", () => {
		const none = [
			runOf(50, { fiveStarSeconds: undefined }),
			runOf(50, { missionId: "mvm_example_workshop" }),
			runOf(50, { invalid: { reason: "cash", wave: 2 } }),
		];
		for (const run of none) {
			expect(eliteXpForRun(run, ELITE_XP)).toBeNull();
		}
	});
});

describe("the tunables of XP for play", () => {
	test("start at the shipped numbers", () => {
		expect(DEFAULT_TUNABLES.playXp).toEqual({
			...PLAY_XP,
			eliteLimit: ELITE_XP.limit,
			elitePerSecond: ELITE_XP.perSecond,
		});
	});

	test("game servers get each rate, with the ones an admin set", () => {
		const tunables = { playXp: { robotKill: 0.5, time: 100 } };
		const sent = pluginTunables(effectiveTunables({ tunables }), tunables);
		expect(sent.playXpRobotKill).toBe(0.5);
		expect(sent.playXpTime).toBe(100);
		expect(sent.playXpPlayerKill).toBe(PLAY_XP.playerKill);
		expect(sent.set).toEqual(["playXpRobotKill", "playXpTime"]);
	});
});
