import { describe, expect, test } from "bun:test";

import { MVM_MISSIONS } from "./mvm-missions";
import { MVM_WAVE_PLANS } from "./mvm-wave-pars.generated";
import {
	fallbackPlan,
	mercDps,
	missionWavePars,
	STAR_XP,
	starsForTime,
	starTargets,
	WAVE_PAR_TUNING,
	type WavePlan,
	wavePar,
} from "./wave-pars";

const plan: WavePlan = {
	fixedHealth: 0,
	fixedRobots: 0,
	health: 30_000,
	robots: 60,
	schedule: 120,
};

describe("star times", () => {
	test("par is at or under par for 5 stars, any clear earns 1", () => {
		expect(starsForTime(100, 100)).toBe(5);
		expect(starsForTime(125, 100)).toBe(4);
		expect(starsForTime(150, 100)).toBe(3);
		expect(starsForTime(200, 100)).toBe(2);
		expect(starsForTime(201, 100)).toBe(1);
		expect(starsForTime(5000, 100)).toBe(1);
		expect(starsForTime(0, 100)).toBe(5);
	});

	test("an unknown par still pays the 1 star of a clear", () => {
		expect(starsForTime(60, 0)).toBe(1);
		expect(starsForTime(Number.NaN, 90)).toBe(1);
	});

	test("targets are the slowest time for 5, 4, 3 and 2 stars", () => {
		expect(starTargets(120)).toEqual([120, 150, 180, 240]);
	});

	test("damage per merc grows with the waves up to its cap", () => {
		expect(mercDps(1)).toBe(WAVE_PAR_TUNING.mercDps);
		expect(mercDps(2)).toBe(
			WAVE_PAR_TUNING.mercDps + WAVE_PAR_TUNING.mercDpsPerWave
		);
		expect(mercDps(99)).toBe(WAVE_PAR_TUNING.mercDpsMax);
	});

	test("a smaller squad gets a longer par, never shorter than the schedule", () => {
		const solo = wavePar(plan, 1, 1);
		const full = wavePar(plan, 1, 6);
		expect(solo).toBeGreaterThan(full);
		expect(full).toBeGreaterThanOrEqual(
			plan.schedule + WAVE_PAR_TUNING.walkSeconds
		);
		// Squads past the cap count as the cap.
		expect(wavePar(plan, 1, 40)).toBe(
			wavePar(plan, 1, WAVE_PAR_TUNING.maxSquad)
		);
		expect(wavePar(plan, 1, 0)).toBe(solo);
	});

	test("more robots than the popfile (a Bot Multiplier) lengthen the par", () => {
		expect(wavePar(plan, 1, 2, 3)).toBeGreaterThan(wavePar(plan, 1, 2));
		expect(wavePar(plan, 1, 2, 0.5)).toBe(wavePar(plan, 1, 2));
	});

	test("a tiny wave still has the shortest par", () => {
		const tiny = { ...plan, health: 100, robots: 1, schedule: 0 };
		expect(wavePar(tiny, 1, 6)).toBe(WAVE_PAR_TUNING.minSeconds);
	});

	test("every stock mission has a plan for each of its waves", () => {
		for (const mission of MVM_MISSIONS) {
			const plans = MVM_WAVE_PLANS[mission.popfile.toLowerCase()];
			expect(plans, mission.popfile).toBeDefined();
			expect(plans?.length, mission.popfile).toBe(mission.waves);
		}
	});

	test("generated plans are whole, finite and under an hour", () => {
		for (const [id, plans] of Object.entries(MVM_WAVE_PLANS)) {
			for (const p of plans) {
				for (const value of Object.values(p)) {
					expect(Number.isInteger(value) && value >= 0, id).toBe(true);
				}
				expect(p.schedule, id).toBeLessThan(3600);
			}
		}
	});

	test("missions read by popfile name, with or without the path", () => {
		const pars = missionWavePars("scripts/population/mvm_decoy.pop", 6);
		expect(pars).toEqual(missionWavePars("mvm_decoy", 6));
		expect(pars?.length).toBe(MVM_WAVE_PLANS.mvm_decoy?.length);
		expect(missionWavePars("not_a_popfile", 6)).toBeNull();
	});

	test("the fallback grows with the enemy count", () => {
		expect(wavePar(fallbackPlan(80), 1, 4)).toBeGreaterThan(
			wavePar(fallbackPlan(20), 1, 4)
		);
		expect(fallbackPlan(-5).robots).toBe(0);
	});

	test("a mission star is worth more than a wave star", () => {
		expect(STAR_XP.run).toBeGreaterThan(STAR_XP.wave);
	});
});
