// Generated Gauntlet missions. A seed (gauntlet-seed.ts) and a stock MvM map
// give one mission, always the same: its waves, robots, giants, bosses, tanks
// and credits. The API renders it as a popfile (gauntlet-procgen-popfile.ts)
// and the plugin loads it at the start of a run, so no two runs are alike
// and any run can be played again from its seed.
//
// Fair by construction, for the tier and the squad the seed was made for:
//   - every wave has a budget, and its robots cost no more than that;
//   - giants come in a chain (each group waits for the one before to die),
//     no more of them alive at once than the giant cap;
//   - at most one boss robot a wave, never on a Halloween boss wave;
//   - tanks only on maps with tank paths, no more at once than the tank cap;
//   - every wave drops at least the tier's minimum of credits;
//   - only robots of TF2's own robot_standard.pop and robot_giant.pop, and
//     only the spawns and paths the map's stock missions use.

import { GAUNTLET_BOSS_EVERY } from "./gauntlet";
import { GAUNTLET_MAP_ROUTES } from "./gauntlet-map-routes.generated";
import {
	BOSS_HEALTH_PER_COST,
	GAUNTLET_BUSTER,
	GAUNTLET_SUPPORT,
	gauntletRobotPool,
	gauntletTemplate,
} from "./gauntlet-procgen-catalog";
import type {
	GauntletMapRoutes,
	GauntletMission,
	GauntletRouteUse,
	GauntletSpawnSpec,
	GauntletSupportSpec,
	GauntletTier,
	GauntletWaveSpec,
} from "./gauntlet-procgen-types";
import { type GauntletSeed, parseGauntletSeed } from "./gauntlet-seed";
import { chooseWith, seededRandom, shuffleWith } from "./lib/seeded";
import { MVM_MISSIONS } from "./mvm-missions";

/** Bump when a seed would build a different mission: old seeds stop
 * replaying the same waves, so the board shows the version with them. */
export const GAUNTLET_PROCGEN_VERSION = 1;
/** Waves in a generated mission; past them TF2's endless mode loops them
 * while the plugin's threat keeps rising. */
export const GAUNTLET_PROCGEN_WAVES = 30;
/** Robots TF2 keeps alive on BLU at once. */
export const GAUNTLET_ROBOT_LIMIT = 22;

const BASE_BUDGET: Record<GauntletTier, number> = {
	0: 70,
	1: 90,
	2: 115,
	3: 140,
};
const GIANT_FROM: Record<GauntletTier, number> = { 0: 3, 1: 2, 2: 1, 3: 1 };
const TANK_FROM: Record<GauntletTier, number> = { 0: 3, 1: 3, 2: 2, 3: 2 };
const BOSS_FROM: Record<GauntletTier, number> = { 0: 12, 1: 9, 2: 7, 3: 6 };
const STARTING_CURRENCY: Record<GauntletTier, number> = {
	0: 1000,
	1: 1000,
	2: 1200,
	3: 1400,
};
const SKILLS = ["Easy", "Normal", "Hard", "Expert"] as const;
const TANK_HEALTH_PER_COST = 500;
const TANK_MIN_HEALTH = 4000;
const TANK_MAX_HEALTH = 60_000;
/** Robots the Mission blocks keep alive at most: a Sentry Buster, 2 Snipers,
 * a Spy and an Engineer. */
const SUPPORT_MAX = 5;

/** The tier of a playlist mission: its stock difficulty (nightmare plays as
 * expert); normal when the mission is not a stock one. */
export function gauntletTierOf(mission: string): GauntletTier {
	const difficulty = MVM_MISSIONS.find(
		(entry) => entry.popfile === mission.toLowerCase()
	)?.difficulty;
	switch (difficulty) {
		case "intermediate":
			return 1;
		case "advanced":
			return 2;
		case "expert":
		case "nightmare":
			return 3;
		default:
			return 0;
	}
}

/** The map's routes, or undefined when the generator does not know it. */
export function gauntletMapRoutes(map: string): GauntletMapRoutes | undefined {
	const id = map.toLowerCase();
	return GAUNTLET_MAP_ROUTES.find(
		(entry) => entry.map === id && entry.spawns.length > 0
	);
}

/** Budget points of a wave: more for higher tiers, bigger squads and deeper
 * waves, a fifth less when a Halloween boss joins. */
export function gauntletWaveBudget(
	tier: GauntletTier,
	mercs: number,
	wave: number
): number {
	const squad = (2 + mercs) / 8;
	const depth = 1 + 0.12 * (wave - 1);
	const halloween = wave % GAUNTLET_BOSS_EVERY === 0 ? 0.8 : 1;
	return Math.round(BASE_BUDGET[tier] * squad * depth * halloween);
}

/** Giants alive at once, at most. */
export function gauntletGiantCap(tier: GauntletTier, mercs: number): number {
	return Math.min(
		4,
		Math.max(1, 1 + Math.floor(tier / 2) + Math.floor(mercs / 3))
	);
}

/** Tanks out at once, at most. */
export function gauntletTankCap(tier: GauntletTier, mercs: number): number {
	return tier >= 2 && mercs >= 4 ? 2 : 1;
}

/** Common robots alive at once, at most, over all of a wave's groups: what
 * TF2's robot limit leaves after the giants and the Mission robots. */
export function gauntletCommonCap(tier: GauntletTier, mercs: number): number {
	return Math.min(
		GAUNTLET_ROBOT_LIMIT - gauntletGiantCap(tier, mercs) - SUPPORT_MAX,
		6 + 2 * mercs
	);
}

/** Credits a wave drops, at least, so upgrades keep pace with the waves. */
export function gauntletMinCurrency(tier: GauntletTier, wave: number): number {
	return Math.min(1400, 500 + 50 * tier + 40 * (wave - 1));
}

const round = (value: number, step: number) => Math.round(value / step) * step;

function weighted(random: () => number, uses: readonly GauntletRouteUse[]) {
	const total = uses.reduce((sum, entry) => sum + entry.uses, 0);
	let roll = random() * total;
	for (const entry of uses) {
		roll -= entry.uses;
		if (roll < 0) {
			return entry.name;
		}
	}
	return uses[0]?.name ?? "";
}

/** Where giants and bosses spawn: the map's giant spawn, else its main one. */
function giantSpawn(routes: GauntletMapRoutes): string {
	return (
		routes.spawns.find((entry) => entry.name.includes("giant"))?.name ??
		routes.spawns[0]?.name ??
		""
	);
}

interface WaveContext {
	mercs: number;
	random: () => number;
	routes: GauntletMapRoutes;
	tier: GauntletTier;
	wave: number;
}

function tankSpawn(ctx: WaveContext, budget: number): GauntletSpawnSpec | null {
	const { random, routes, tier, mercs, wave } = ctx;
	if (
		routes.tankPaths.length === 0 ||
		wave % GAUNTLET_BOSS_EVERY === 0 ||
		wave < TANK_FROM[tier] ||
		random() >= 0.3 + 0.05 * tier
	) {
		return null;
	}
	const count = gauntletTankCap(tier, mercs) === 2 && random() < 0.4 ? 2 : 1;
	const health = Math.min(
		TANK_MAX_HEALTH,
		Math.max(
			TANK_MIN_HEALTH,
			round((budget * 0.35 * TANK_HEALTH_PER_COST) / count, 500)
		)
	);
	const cost = Math.ceil((health * count) / TANK_HEALTH_PER_COST);
	if (cost > budget * 0.5) {
		return null;
	}
	return {
		cost,
		count,
		currency: 0,
		health,
		kind: "tank",
		maxActive: count,
		name: `w${wave}_tank`,
		spawnCount: 1,
		tank: { path: weighted(random, routes.tankPaths), speed: 75 },
		template: "Tank",
		waitBeforeStarting: round(random() * 20, 5),
		waitBetweenSpawns: 30,
		where: "",
	};
}

function giantSpawns(ctx: WaveContext, budget: number, left: number) {
	const { random, routes, tier, mercs, wave } = ctx;
	const spawns: GauntletSpawnSpec[] = [];
	if (wave < GIANT_FROM[tier]) {
		return spawns;
	}
	const cap = gauntletGiantCap(tier, mercs);
	let share = Math.min(
		left,
		budget * (0.25 + 0.1 * random() + Math.min(0.15, 0.01 * wave))
	);
	const groups = tier >= 1 && random() < 0.5 ? 2 : 1;
	const pool = shuffleWith(random, gauntletRobotPool("giant", tier, wave));
	for (const giant of pool) {
		if (spawns.length >= groups || giant.cost > share) {
			continue;
		}
		const count = Math.min(cap * 2, Math.floor(share / giant.cost));
		const before = spawns.at(-1);
		spawns.push({
			cost: count * giant.cost,
			count,
			currency: 0,
			kind: "giant",
			maxActive: Math.min(count, cap),
			name: `w${wave}_giant${spawns.length + 1}`,
			spawnCount: 1,
			template: giant.template,
			waitBeforeStarting: before ? 5 : round(10 + random() * 20, 5),
			waitBetweenSpawns: round(10 + random() * 10, 5),
			...(before ? { waitForAllDead: before.name } : {}),
			where: giantSpawn(routes),
		});
		share -= count * giant.cost;
	}
	return spawns;
}

function bossSpawn(
	ctx: WaveContext,
	left: number,
	after: GauntletSpawnSpec | undefined
): GauntletSpawnSpec | null {
	const { random, routes, tier, mercs, wave } = ctx;
	if (
		wave % GAUNTLET_BOSS_EVERY === 0 ||
		wave < BOSS_FROM[tier] ||
		random() >= 0.3 + 0.05 * tier
	) {
		return null;
	}
	const boss = chooseWith(random, gauntletRobotPool("boss", tier, wave));
	const base = gauntletTemplate(boss.template)?.health ?? boss.health;
	const health = round((base * (2 + mercs)) / 8, 1000);
	const cost = Math.ceil(health / BOSS_HEALTH_PER_COST);
	if (cost > left * 0.6) {
		return null;
	}
	return {
		cost,
		count: 1,
		currency: 0,
		health,
		kind: "boss",
		maxActive: 1,
		name: `w${wave}_boss`,
		spawnCount: 1,
		template: boss.template,
		waitBeforeStarting: after ? 5 : 30,
		waitBetweenSpawns: 0,
		...(after ? { waitForAllDead: after.name } : {}),
		where: giantSpawn(routes),
	};
}

function commonSpawns(ctx: WaveContext, left: number): GauntletSpawnSpec[] {
	const { random, routes, tier, mercs, wave } = ctx;
	// Two lanes: each group after the first two waits for the group two
	// before it to die, so no more than two groups are out at once.
	const active = Math.floor(gauntletCommonCap(tier, mercs) / 2);
	const pool = shuffleWith(random, gauntletRobotPool("common", tier, wave));
	const picked = pool.slice(0, 3 + Math.floor(random() * 3));
	const weights = picked.map(() => 0.7 + random() * 0.6);
	const total = weights.reduce((sum, value) => sum + value, 0);
	let budget = left;
	const counts = picked.map((robot, index) => {
		const share = (left * (weights[index] ?? 1)) / total;
		const count = Math.max(0, Math.floor(share / robot.cost));
		budget -= count * robot.cost;
		return count;
	});
	// Spend what rounding left over, a robot at a time.
	for (let spent = true; spent; ) {
		spent = false;
		for (const [index, robot] of picked.entries()) {
			if (robot.cost <= budget) {
				counts[index] = (counts[index] ?? 0) + 1;
				budget -= robot.cost;
				spent = true;
			}
		}
	}
	const skill = SKILLS[Math.min(3, tier + (wave >= 15 ? 1 : 0))] ?? "Normal";
	const spawns: GauntletSpawnSpec[] = [];
	for (const [index, robot] of picked.entries()) {
		const count = counts[index] ?? 0;
		if (count === 0) {
			continue;
		}
		const maxActive = Math.min(count, active);
		const before = spawns.at(-2);
		spawns.push({
			cost: count * robot.cost,
			count,
			currency: 0,
			kind: "common",
			maxActive,
			name: `w${wave}_${String.fromCharCode(97 + spawns.length)}`,
			...(robot.template.startsWith("@") ? { skill } : {}),
			spawnCount: Math.min(maxActive, 1 + Math.floor(random() * 3)),
			template: robot.template,
			waitBeforeStarting: before
				? round(3 + random() * 5, 1)
				: spawns.length * round(8 + random() * 6, 1),
			waitBetweenSpawns: round(4 + random() * 6, 1),
			...(before ? { waitForAllDead: before.name } : {}),
			where: weighted(random, routes.spawns),
		});
	}
	return spawns;
}

/** Shares the wave's credits over its groups by what they cost. */
function payOut(spawns: GauntletSpawnSpec[], currency: number) {
	const cost = spawns.reduce((sum, spawn) => sum + spawn.cost, 0);
	let paid = 0;
	for (const spawn of spawns) {
		spawn.currency = cost > 0 ? Math.floor((currency * spawn.cost) / cost) : 0;
		paid += spawn.currency;
	}
	const biggest = [...spawns].sort((a, b) => b.cost - a.cost)[0];
	if (biggest) {
		biggest.currency += currency - paid;
	}
}

function generateWave(ctx: WaveContext): GauntletWaveSpec {
	const { random, tier, mercs, wave } = ctx;
	const budget = gauntletWaveBudget(tier, mercs, wave);
	const spawns: GauntletSpawnSpec[] = [];
	let left = budget;
	const tank = tankSpawn(ctx, budget);
	if (tank) {
		spawns.push(tank);
		left -= tank.cost;
	}
	const giants = giantSpawns(ctx, budget, left);
	for (const giant of giants) {
		spawns.push(giant);
		left -= giant.cost;
	}
	const boss = bossSpawn(ctx, left, giants.at(-1));
	if (boss) {
		spawns.push(boss);
		left -= boss.cost;
	}
	spawns.push(...commonSpawns(ctx, left));
	const currency =
		Math.ceil((gauntletMinCurrency(tier, wave) * (1 + 0.2 * random())) / 50) *
		50;
	payOut(spawns, currency);
	return {
		budget,
		currency,
		halloweenBoss: wave % GAUNTLET_BOSS_EVERY === 0,
		spawns,
		wave,
	};
}

function support(
	routes: GauntletMapRoutes,
	tier: GauntletTier,
	mercs: number,
	random: () => number
): GauntletSupportSpec[] {
	const missions: GauntletSupportSpec[] = [
		{
			beginAtWave: 2,
			cooldown: 35,
			desiredCount: 1,
			initialCooldown: 5,
			objective: "DestroySentries",
			template: GAUNTLET_BUSTER,
			where:
				routes.busterSpots.length > 0
					? routes.busterSpots
					: [routes.spawns[0]?.name ?? ""],
		},
	];
	if (tier >= 1 && routes.sniperSpots.length > 0) {
		missions.push({
			beginAtWave: Math.max(2, 5 - tier),
			cooldown: 60 - 10 * tier,
			desiredCount: tier >= 3 && mercs >= 4 ? 2 : 1,
			initialCooldown: 30,
			objective: "Sniper",
			template: chooseWith(random, GAUNTLET_SUPPORT.sniper),
			where: routes.sniperSpots,
		});
	}
	if (tier >= 2 && routes.spySpots.length > 0) {
		missions.push({
			beginAtWave: 6 - tier,
			cooldown: 50,
			desiredCount: 1,
			initialCooldown: 30,
			objective: "Spy",
			template: chooseWith(random, GAUNTLET_SUPPORT.spy),
			where: routes.spySpots,
		});
	}
	if (tier >= 2 && routes.engineerSpots.length > 0) {
		missions.push({
			beginAtWave: 5,
			cooldown: 60,
			desiredCount: 1,
			initialCooldown: 30,
			objective: "Engineer",
			template: chooseWith(random, GAUNTLET_SUPPORT.engineer),
			where: routes.engineerSpots,
		});
	}
	return missions;
}

/** The mission a seed builds on a map; null when the generator does not know
 * the map. */
export function generateGauntletMission(
	seed: GauntletSeed | string,
	map: string
): GauntletMission | null {
	const parsed = typeof seed === "string" ? parseGauntletSeed(seed) : seed;
	const routes = gauntletMapRoutes(map);
	if (!(parsed && routes)) {
		return null;
	}
	const { code, mercs, tier } = parsed;
	const random = seededRandom(
		`gauntlet:v${GAUNTLET_PROCGEN_VERSION}:${routes.map}:${code}`
	);
	const missions = support(routes, tier, mercs, random);
	const waves = Array.from({ length: GAUNTLET_PROCGEN_WAVES }, (_, index) =>
		generateWave({ mercs, random, routes, tier, wave: index + 1 })
	);
	return {
		code,
		map: routes.map,
		mercs,
		routes,
		startingCurrency: STARTING_CURRENCY[tier],
		support: missions,
		tier,
		version: GAUNTLET_PROCGEN_VERSION,
		waves,
	};
}
