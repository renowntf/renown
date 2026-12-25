// The spawn schedule of a mission's waves, read from its population file: how
// long each wave takes to send every robot that must die, and how much health
// those robots carry. wave-pars.ts makes the star times from it, and
// plugin-test-waves.ts tells the self-test how long a wave may take.
//
// The schedule is played out in steps of a quarter second: each WaveSpawn
// waits WaitBeforeStarting after its WaitForAllSpawned or WaitForAllDead names
// are met, then sends SpawnCount robots every WaitBetweenSpawns (or that long
// after its last ones died, with WaitBetweenSpawnsAfterDeath) while MaxActive
// and the robot cap allow. A robot is counted dead one walk after it spawns,
// so MaxActive holds the schedule up the way a squad that kills robots on
// arrival sees it. Support spawners never end a wave and are left out.
//
// A WaveSpawn without robots is a pause: TF2 runs its WaitBeforeStarting, then
// calls it done, and whatever waits on its name goes on. One that is not
// support also keeps the wave open until then.

import {
	WAVE_PAR_TUNING,
	type WavePlan,
} from "../packages/game-data/src/wave-pars";
import { spawners } from "./popfile-bots";
import {
	block,
	get,
	getAll,
	type Kv,
	loadTemplates,
	lower,
	type PopReader,
	str,
} from "./popfile-kv";

/** Robots TF2 keeps on BLU at once (tf_mvm_max_invaders). */
const ROBOT_CAP = 22;
const STEP = 0.25;
/** A wave whose schedule runs past this is cut here and logged. */
export const LONGEST = 3600;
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
	/** A pause's wait is over; a WaveSpawn without robots has only that. */
	paused: boolean;
	spawned: number;
	startAt: number | null;
	support: boolean;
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
		if (!body) {
			continue;
		}
		const support = str(get(body, "Support")) !== undefined;
		const total = Math.max(0, Math.floor(num(body, "TotalCount", 0)));
		if (support && total > 0) {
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
			paused: false,
			spawned: 0,
			startAt: null,
			support,
			total,
			waitBefore: num(body, "WaitBeforeStarting", 0),
			waitForDead: lower(str(get(body, "WaitForAllDead")) ?? ""),
			waitForSpawned: lower(str(get(body, "WaitForAllSpawned")) ?? ""),
		});
	}
	return out;
}

const isPause = (s: Spawner) => s.total === 0;
const doneSpawning = (s: Spawner) =>
	isPause(s) ? s.paused : s.spawned >= s.total;
/** Whether the wave cannot end before this spawner is done. */
const holdsWave = (s: Spawner) => !(isPause(s) && s.support);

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
 * when one did, or when a pause that holds the wave ended.
 */
function tick(list: Spawner[], t: number): boolean {
	let onField = 0;
	for (const s of list) {
		s.alive = s.alive.filter((dies) => dies > t);
		onField += s.fixed ? 0 : s.alive.length;
	}
	let moved = false;
	for (const s of list) {
		if (s.startAt === null) {
			if (ready(s, list)) {
				s.startAt = t + s.waitBefore;
				s.nextAt = s.startAt;
			}
			continue;
		}
		if (isPause(s)) {
			moved ||= !s.paused && t >= s.startAt && holdsWave(s);
			s.paused ||= t >= s.startAt;
			continue;
		}
		const sent = spawnBatch(s, t, onField);
		onField += s.fixed ? 0 : sent;
		moved ||= sent > 0;
	}
	return moved;
}

/** Seconds until the last robot that must die has spawned and no pause is left. */
function schedule(list: Spawner[], label: string): number {
	let last = 0;
	for (let t = 0; t <= LONGEST; t += STEP) {
		if (tick(list, t)) {
			last = t;
		}
		if (list.every((s) => doneSpawning(s) || !holdsWave(s))) {
			return Math.round(last);
		}
	}
	console.warn(
		`${label}: the schedule never finished in ${LONGEST} s; cut there. Still waiting:`,
		list
			.filter((s) => holdsWave(s) && !doneSpawning(s))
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

/**
 * Every wave of a mission. `from` is the folders with the popfiles, or a
 * reader of them.
 */
export function missionPlans(
	from: readonly string[] | PopReader,
	file: string
): WavePlan[] {
	const templates = new Map<string, Kv>();
	const { schedule: root } = loadTemplates(from, file, templates);
	return getAll(root, "Wave").flatMap((wave, index) => {
		const body = block(wave);
		return body
			? [plan(readSpawners(body, templates), `${file} wave ${index + 1}`)]
			: [];
	});
}
