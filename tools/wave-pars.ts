// Star times from the missions' population files: for every wave, when its
// last robot that must die spawns and how much health those robots carry
// (WavePlan in packages/game-data/src/wave-pars.ts, which has the rules).
// Writes the same data twice:
//
//   packages/game-data/src/mvm-wave-pars.generated.ts            site and API
//   game/tf/addons/sourcemod/scripting/renown/wave_pars.generated.inc  the plugin
//
//   bun tools/wave-pars.ts <folder with .pop files> [more folders...]
//
// Pass the stock files (tf2_misc_dir.vpk, scripts/population/) first, then
// the community ones (game/tf/scripts/population/ in this repo).
//
// The spawn schedule is played out in steps of a quarter second: each
// WaveSpawn waits WaitBeforeStarting after its WaitForAllSpawned or
// WaitForAllDead names are met, then sends SpawnCount robots every
// WaitBetweenSpawns (or that long after its last ones died, with
// WaitBetweenSpawnsAfterDeath) while MaxActive and the robot cap allow. A
// robot is counted dead one walk after it spawns, so MaxActive holds the
// schedule up the way a squad that kills robots on arrival sees it. Support
// spawners never end a wave and are left out.

import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
	WAVE_PAR_TUNING,
	type WavePlan,
	wavePar,
} from "../packages/game-data/src/wave-pars";
import { missionNameOfFile } from "../packages/game-data/src/workshop-files";
import { spawners } from "./popfile-bots";
import {
	block,
	get,
	getAll,
	type Kv,
	loadTemplates,
	lower,
	str,
} from "./popfile-kv";

/** Robots TF2 keeps on BLU at once (tf_mvm_max_invaders). */
const ROBOT_CAP = 22;
const STEP = 0.25;
/** A wave whose schedule runs past this is cut here and logged. */
const LONGEST = 3600;
/** A popfile name that needs no quotes as an object key. */
const PLAIN_KEY = /^[a-z_][a-z0-9_]*$/;
/** TF2's own default when a Tank block names no Health. */
const TANK_HEALTH = 25_000;

interface Spawner {
	afterDeath: boolean;
	alive: number[];
	batch: number;
	every: number;
	fixed: boolean;
	health: number;
	maxActive: number;
	name: string;
	nextAt: number;
	spawned: number;
	startAt: number | null;
	total: number;
	waitBefore: number;
	waitForDead: string;
	waitForSpawned: string;
}

const num = (body: Kv, name: string, fallback: number) => {
	const text = str(get(body, name));
	const value = Number(text);
	return text !== undefined && Number.isFinite(value) ? value : fallback;
};

/** Average health of one robot of the spawner, and whether it is a Tank or boss. */
function unit(
	body: Kv,
	templates: Map<string, Kv>
): { fixed: boolean; health: number } {
	const tank = block(get(body, "Tank"));
	if (tank) {
		return { fixed: true, health: num(tank, "Health", TANK_HEALTH) };
	}
	const parts = spawners(body, templates, 1);
	let shares = 0;
	let health = 0;
	let boss = false;
	for (const { bot, share } of parts) {
		shares += share;
		if (bot === "tank") {
			health += share * TANK_HEALTH;
			boss = true;
		} else {
			health += share * (bot.health ?? 125);
			boss ||= bot.attributes.some((a) => lower(a) === "usebosshealthbar");
		}
	}
	return { fixed: boss, health: shares > 0 ? health / shares : 0 };
}

function readSpawners(wave: Kv, templates: Map<string, Kv>): Spawner[] {
	const out: Spawner[] = [];
	for (const value of getAll(wave, "WaveSpawn")) {
		const body = block(value);
		if (!body || str(get(body, "Support")) !== undefined) {
			continue;
		}
		const total = Math.max(0, Math.floor(num(body, "TotalCount", 0)));
		if (total === 0) {
			continue;
		}
		const afterDeath =
			str(get(body, "WaitBetweenSpawnsAfterDeath")) !== undefined;
		out.push({
			afterDeath,
			alive: [],
			batch: Math.max(1, Math.floor(num(body, "SpawnCount", 1))),
			every: afterDeath
				? num(body, "WaitBetweenSpawnsAfterDeath", 0)
				: num(body, "WaitBetweenSpawns", 0),
			...unit(body, templates),
			maxActive: Math.max(1, Math.floor(num(body, "MaxActive", 999))),
			name: lower(str(get(body, "Name")) ?? ""),
			nextAt: 0,
			spawned: 0,
			startAt: null,
			total,
			waitBefore: num(body, "WaitBeforeStarting", 0),
			waitForDead: lower(str(get(body, "WaitForAllDead")) ?? ""),
			waitForSpawned: lower(str(get(body, "WaitForAllSpawned")) ?? ""),
		});
	}
	return out;
}

const doneSpawning = (s: Spawner) => s.spawned >= s.total;

/**
 * Whether the spawner's WaitForAllSpawned and WaitForAllDead names are met.
 * A WaveSpawn that waits on its own name (a community popfile slip) waits on
 * the others of that name only.
 */
function ready(s: Spawner, list: readonly Spawner[]): boolean {
	const named = (name: string) =>
		list.filter((other) => other !== s && other.name === name);
	const spawnedOk =
		!s.waitForSpawned || named(s.waitForSpawned).every(doneSpawning);
	const deadOk =
		!s.waitForDead ||
		named(s.waitForDead).every(
			(other) => doneSpawning(other) && other.alive.length === 0
		);
	return spawnedOk && deadOk;
}

/** Sends the spawner's next batch at `t` if it may. Returns how many came. */
function spawnBatch(s: Spawner, t: number, onField: number): number {
	const waiting =
		doneSpawning(s) || t < s.nextAt || (s.afterDeath && s.alive.length > 0);
	const batch = Math.min(s.batch, s.total - s.spawned);
	const room =
		s.alive.length + batch <= s.maxActive &&
		(s.fixed || onField + batch <= ROBOT_CAP);
	if (waiting || !room) {
		return 0;
	}
	const life = WAVE_PAR_TUNING.walkSeconds;
	s.alive.push(...Array.from({ length: batch }, () => t + life));
	s.spawned += batch;
	// After death: the wait runs from when this batch is gone.
	s.nextAt = s.afterDeath ? t + life + s.every : t + s.every;
	return batch;
}

/**
 * One step of the schedule at `t`: robots that reached the fight die,
 * spawners whose wait is met start, and each sends a batch if it may. True
 * when one did.
 */
function tick(list: Spawner[], t: number): boolean {
	let onField = 0;
	for (const s of list) {
		s.alive = s.alive.filter((dies) => dies > t);
		onField += s.fixed ? 0 : s.alive.length;
	}
	let spawned = false;
	for (const s of list) {
		if (s.startAt === null) {
			if (ready(s, list)) {
				s.startAt = t + s.waitBefore;
				s.nextAt = s.startAt;
			}
			continue;
		}
		const sent = spawnBatch(s, t, onField);
		onField += s.fixed ? 0 : sent;
		spawned ||= sent > 0;
	}
	return spawned;
}

/** Seconds until the last robot that must die has spawned. */
function schedule(list: Spawner[], label: string): number {
	let last = 0;
	for (let t = 0; t <= LONGEST; t += STEP) {
		if (tick(list, t)) {
			last = t;
		}
		if (list.every(doneSpawning)) {
			return Math.round(last);
		}
	}
	console.warn(
		`${label}: the schedule never finished in ${LONGEST} s; cut there. Still waiting:`,
		list
			.filter((s) => s.spawned < s.total)
			.map(
				(s) =>
					`${s.name} ${s.spawned}/${s.total} batch ${s.batch} max ${s.maxActive} start ${s.startAt} wait ${s.waitForSpawned}/${s.waitForDead}`
			)
	);
	return LONGEST;
}

function plan(list: Spawner[], label: string): WavePlan {
	const sum = (pick: (s: Spawner) => number, fixed: boolean) =>
		list.filter((s) => s.fixed === fixed).reduce((n, s) => n + pick(s), 0);
	return {
		fixedHealth: Math.round(sum((s) => s.health * s.total, true)),
		fixedRobots: sum((s) => s.total, true),
		health: Math.round(sum((s) => s.health * s.total, false)),
		robots: sum((s) => s.total, false),
		schedule: schedule(list, label),
	};
}

function missionPlans(folders: readonly string[], file: string): WavePlan[] {
	const templates = new Map<string, Kv>();
	const { schedule: root } = loadTemplates(folders, file, templates);
	return getAll(root, "Wave").flatMap((wave, index) => {
		const body = block(wave);
		return body
			? [plan(readSpawners(body, templates), `${file} wave ${index + 1}`)]
			: [];
	});
}

/** Least squares of y on x through every wave: [intercept, slope]. */
function fit(points: readonly [number, number][]): [number, number] {
	const n = points.length;
	const mx = points.reduce((s, [x]) => s + x, 0) / n;
	const my = points.reduce((s, [, y]) => s + y, 0) / n;
	const sxy = points.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0);
	const sxx = points.reduce((s, [x]) => s + (x - mx) ** 2, 0);
	const slope = sxx > 0 ? sxy / sxx : 0;
	return [my - slope * mx, slope];
}

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
	throw new Error("Pass the folders that hold the .pop files.");
}

const missions = new Map<string, WavePlan[]>();
for (const dir of dirs) {
	for (const file of readdirSync(dir).sort()) {
		// A Workshop mission's file is not named as the mission (#315).
		const id = missionNameOfFile(lower(file).replace(/\.pop$/, ""));
		if (
			!lower(file).endsWith(".pop") ||
			id.startsWith("robot_") ||
			missions.has(id)
		) {
			continue;
		}
		const plans = missionPlans(dirs, file);
		if (plans.length > 0) {
			missions.set(id, plans);
		}
	}
}

// The plugin's fallback for a popfile the tool never saw: schedule and
// health from the wave's enemy count, fitted on every wave read here.
const all = [...missions.values()].flat();
const counted = all.filter((p) => p.robots + p.fixedRobots > 0);
const [scheduleBase, schedulePerRobot] = fit(
	counted.map((p) => [p.robots + p.fixedRobots, p.schedule])
);
const healthPerRobot =
	counted.reduce((n, p) => n + p.health + p.fixedHealth, 0) /
	Math.max(
		1,
		counted.reduce((n, p) => n + p.robots + p.fixedRobots, 0)
	);
const fitted = {
	healthPerRobot: Math.round(healthPerRobot),
	scheduleBase: Math.max(0, Math.round(scheduleBase)),
	schedulePerRobot: Math.round(Math.max(0, schedulePerRobot) * 100) / 100,
};

const ids = [...missions.keys()].sort();
const key = (id: string) => (PLAIN_KEY.test(id) ? id : JSON.stringify(id));
const row = (p: WavePlan) =>
	`[${p.schedule}, ${p.robots}, ${p.health}, ${p.fixedRobots}, ${p.fixedHealth}]`;

const root = join(import.meta.dir, "..");
writeFileSync(
	join(root, "packages", "game-data", "src", "mvm-wave-pars.generated.ts"),
	`// Generated by tools/wave-pars.ts from the missions' population files.
// Do not edit by hand: run the tool again. The plugin's copy is
// renown/wave_pars.generated.inc.
//
// Per popfile, per wave: [schedule seconds, robots, their health, Tanks and
// bosses, their health]. Rules: wave-pars.ts.

import type { WavePlan } from "./wave-pars";

type Row = readonly [number, number, number, number, number];

const ROWS: Readonly<Record<string, readonly Row[]>> = {
${ids.map((id) => `\t${key(id)}: [${(missions.get(id) ?? []).map(row).join(", ")}],`).join("\n")}
};

/** For a popfile the tool never saw, from the wave's enemy count. */
export const WAVE_PAR_FALLBACK = {
	healthPerRobot: ${fitted.healthPerRobot},
	scheduleBase: ${fitted.scheduleBase},
	schedulePerRobot: ${fitted.schedulePerRobot},
} as const;

export const MVM_WAVE_PLANS: Readonly<Record<string, readonly WavePlan[]>> =
\tObject.fromEntries(
\t\tObject.entries(ROWS).map(([id, rows]) => [
\t\t\tid,
\t\t\trows.map(([schedule, robots, health, fixedRobots, fixedHealth]) => ({
\t\t\t\tfixedHealth,
\t\t\t\tfixedRobots,
\t\t\t\thealth,
\t\t\t\trobots,
\t\t\t\tschedule,
\t\t\t})),
\t\t])
\t);
`
);

// SourcePawn: one flat table, popfile names in the same order with the
// index of their first wave, so a lookup is one string compare per popfile.
let first = 0;
const starts: number[] = [];
const flat: WavePlan[] = [];
for (const id of ids) {
	starts.push(first);
	const plans = missions.get(id) ?? [];
	flat.push(...plans);
	first += plans.length;
}
const tuning = WAVE_PAR_TUNING;
writeFileSync(
	join(
		root,
		"game",
		"tf",
		"addons",
		"sourcemod",
		"scripting",
		"renown",
		"wave_pars.generated.inc"
	),
	`#if defined _RENOWN_WAVE_PARS_GENERATED_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_PARS_GENERATED_INCLUDED

// Generated by tools/wave-pars.ts from the missions' population files.
// Do not edit by hand: run the tool again. Same data and tuning as
// packages/game-data/src/mvm-wave-pars.generated.ts and wave-pars.ts.

#define RENOWN_PAR_POPFILES ${ids.length}
#define RENOWN_PAR_WAVES ${flat.length}
#define RENOWN_PAR_WALK ${tuning.walkSeconds}.0
#define RENOWN_PAR_MIN ${tuning.minSeconds}
#define RENOWN_PAR_SMOOTHING ${tuning.smoothing}.0
#define RENOWN_PAR_MAX_SQUAD ${tuning.maxSquad}
#define RENOWN_PAR_DPS ${tuning.mercDps}.0
#define RENOWN_PAR_DPS_PER_WAVE ${tuning.mercDpsPerWave}.0
#define RENOWN_PAR_DPS_MAX ${tuning.mercDpsMax}.0
#define RENOWN_PAR_FALLBACK_SCHEDULE_BASE ${fitted.scheduleBase}.0
#define RENOWN_PAR_FALLBACK_SCHEDULE_PER_ROBOT ${fitted.schedulePerRobot.toFixed(2)}
#define RENOWN_PAR_FALLBACK_HEALTH_PER_ROBOT ${fitted.healthPerRobot}.0

char g_RenownParPopfiles[RENOWN_PAR_POPFILES][] =
{
${ids.map((id) => `    "${id}"`).join(",\n")}
};

// Index of each popfile's first wave in g_RenownParWaves.
int g_RenownParFirst[RENOWN_PAR_POPFILES] =
{
${chunk(starts, 16)
	.map((part) => `    ${part.join(", ")}`)
	.join(",\n")}
};

// Per wave: schedule seconds, robots, their health, Tanks and bosses, their health.
int g_RenownParWaves[RENOWN_PAR_WAVES][5] =
{
${flat.map((p) => `    { ${p.schedule}, ${p.robots}, ${p.health}, ${p.fixedRobots}, ${p.fixedHealth} }`).join(",\n")}
};
`
);

function chunk<T>(items: readonly T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		out.push(items.slice(i, i + size));
	}
	return out;
}

console.log(
	`${missions.size} popfiles, ${flat.length} waves written. Fallback ${JSON.stringify(fitted)}`
);
for (const id of [
	"mvm_decoy",
	"mvm_coaltown_advanced",
	"mvm_mannworks_advanced",
	"mvm_rottenburg_advanced2",
]) {
	const plans = missions.get(id);
	if (plans) {
		for (const squad of [1, 3, 6]) {
			console.log(
				`${id} squad ${squad}: ${plans.map((p, i) => wavePar(p, i + 1, squad)).join(" ")}`
			);
		}
		console.log(
			`  schedule ${plans.map((p) => p.schedule).join(" ")}; hp ${plans.map((p) => p.health + p.fixedHealth).join(" ")}`
		);
	}
}
