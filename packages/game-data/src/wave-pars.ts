// Star times: how fast a wave and a whole mission must be cleared for 1 to
// 5 stars, estimated from the mission's own population file.
//
// tools/wave-pars.ts reads every wave of every popfile into a WavePlan: when
// its last robot that must die spawns (the WaveSpawn timings, MaxActive and
// the WaitForAll chains, with robots dying soon after they reach the fight)
// and how much health those robots carry. A wave's par is the longer of the
// two limits, the spawn schedule and the squad's damage, blended so a wave
// near both takes longer than either, plus the walk from the robots' spawn.
//
//   5 stars   at or under par: a squad that kills robots as they arrive
//   4 stars   up to 1.25 x par
//   3 stars   up to 1.5 x par
//   2 stars   up to 2 x par
//   1 star    any slower clear: it barely held
//
// A mission's stars compare its cleared waves' time (the breaks between
// waves not counted) with the sum of their pars.
// Each wave star pays STAR_XP.wave and each mission star STAR_XP.run, to the
// mercs credited with the wave or the mission. Expeditions keep their own
// stars (one per ten waves, exp_rules.inc): an endless wave has no par.
//
// The plugin has the same rules in renown/wave_pars.inc and the same data in
// renown/wave_pars.generated.inc (written by the tool). Keep them in step.

import { MVM_WAVE_PLANS, WAVE_PAR_FALLBACK } from "./mvm-wave-pars.generated";

const POPFILE_FOLDER = /^scripts\/population\//;
const POPFILE_SUFFIX = /\.pop$/;

/** One wave as the tool read it from the popfile. */
export interface WavePlan {
	/** Health of Tanks and bosses (UseBossHealthBar). */
	fixedHealth: number;
	/** How many of them: Tanks and bosses. */
	fixedRobots: number;
	/** Health of the robots a Bot Multiplier multiplies. */
	health: number;
	/** How many robots must die that a Bot Multiplier multiplies. */
	robots: number;
	/** Seconds from the wave's start until its last robot that must die spawns. */
	schedule: number;
}

export const WAVE_PAR_TUNING = {
	/** A squad above this many mercs is counted as this many. */
	maxSquad: 10,
	/** Damage per second one merc deals in wave 1, upgrades still to buy. */
	mercDps: 150,
	/** The most one merc deals per second, fully upgraded. */
	mercDpsMax: 350,
	/** More per wave, as the credits turn into upgrades. */
	mercDpsPerWave: 25,
	/** The shortest par a wave can have. */
	minSeconds: 45,
	/** Blend of the two limits: higher is closer to the plain longer one. */
	smoothing: 3,
	/** A robot's walk from its spawn into the fight. */
	walkSeconds: 20,
} as const;

/** The most times par for 5, 4, 3 and 2 stars. Slower clears get 1. */
export const STAR_TIME_RATIOS = [1, 1.25, 1.5, 2] as const;

/** XP each star pays: per cleared wave, and per finished mission. */
export const STAR_XP = { run: 100, wave: 25 } as const;

export type StarCount = 1 | 2 | 3 | 4 | 5;

function clampSquad(squad: number): number {
	if (!Number.isFinite(squad)) {
		return 1;
	}
	return Math.min(WAVE_PAR_TUNING.maxSquad, Math.max(1, Math.round(squad)));
}

/** One merc's damage per second in this wave (1-based). */
export function mercDps(wave: number): number {
	const t = WAVE_PAR_TUNING;
	const grown =
		t.mercDps + t.mercDpsPerWave * Math.max(0, Math.floor(wave) - 1);
	return Math.min(t.mercDpsMax, grown);
}

/**
 * Par seconds for one wave. `robotScale` is how many times the popfile's
 * robots the server really sends (a Bot Multiplier), read from the wave's
 * enemy count at its start; 1 when it sends them as written.
 */
export function wavePar(
	plan: WavePlan,
	wave: number,
	squad: number,
	robotScale = 1
): number {
	const t = WAVE_PAR_TUNING;
	const scale = Number.isFinite(robotScale) ? Math.max(1, robotScale) : 1;
	const health = plan.health * scale + plan.fixedHealth;
	const damage = health / (clampSquad(squad) * mercDps(wave));
	const p = t.smoothing;
	const blended = (plan.schedule ** p + damage ** p) ** (1 / p);
	return Math.max(t.minSeconds, Math.round(blended + t.walkSeconds));
}

/** Stars for a clear that took `seconds` against `par`. A clear is never 0. */
export function starsForTime(seconds: number, par: number): StarCount {
	if (!(par > 0 && Number.isFinite(seconds))) {
		return 1;
	}
	const ratio = Math.max(0, seconds) / par;
	const index = STAR_TIME_RATIOS.findIndex((most) => ratio <= most);
	return (index === -1 ? 1 : 5 - index) as StarCount;
}

/** The slowest time for 5, 4, 3 and 2 stars, in whole seconds. */
export function starTargets(
	par: number
): readonly [number, number, number, number] {
	const [five, four, three, two] = STAR_TIME_RATIOS.map((most) =>
		Math.floor(par * most)
	);
	return [five ?? 0, four ?? 0, three ?? 0, two ?? 0];
}

/** The popfile's waves, by popfile name ("mvm_decoy_advanced"). */
export function wavePlans(popfile: string): readonly WavePlan[] | null {
	const key = popfile
		.toLowerCase()
		.replace(POPFILE_FOLDER, "")
		.replace(POPFILE_SUFFIX, "");
	return MVM_WAVE_PLANS[key] ?? null;
}

/**
 * A wave of a popfile the tool never saw (a Workshop map), from the enemy
 * count TF2 shows at its start, fitted on every wave the tool read.
 */
export function fallbackPlan(enemies: number): WavePlan {
	const robots = Math.max(0, Math.floor(enemies));
	const f = WAVE_PAR_FALLBACK;
	return {
		fixedHealth: 0,
		fixedRobots: 0,
		health: robots * f.healthPerRobot,
		robots,
		schedule: Math.round(f.scheduleBase + f.schedulePerRobot * robots),
	};
}

/** Every wave's par for a squad of this size, or null for an unknown popfile. */
export function missionWavePars(
	popfile: string,
	squad: number
): number[] | null {
	const plans = wavePlans(popfile);
	return plans
		? plans.map((plan, index) => wavePar(plan, index + 1, squad))
		: null;
}
