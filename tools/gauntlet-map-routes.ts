// Writes packages/game-data/src/gauntlet-map-routes.generated.ts: what the
// Gauntlet's mission generator (game-data gauntlet-procgen.ts) may use on
// each stock MvM map, read from TF2's own population files in
// tf2_misc_dir.vpk:
//   - the robot spawns ("Where") the stock missions send waves from, with how
//     many WaveSpawns use each, and the spots their Sniper, Spy, Engineer and
//     Sentry Buster missions use;
//   - the path_track nodes their Tanks start on, and the relays a Tank fires
//     when it dies or drops its bomb;
//   - the relays a wave fires (doors, bomb path arrows, holograms) and the
//     map's respawn and event settings;
//   - every robot template in robot_standard.pop and robot_giant.pop, the
//     two files the generated mission builds on.
// Nothing is invented: a name is only there when a stock mission has it.
//
//   TF2_TF_DIR=<tf folder> bun tools/gauntlet-map-routes.ts [--check]
//
// --check exits 1 when the file is not what the tool would write.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { MVM_MISSIONS } from "../packages/game-data/src/mvm-missions";
import { block, get, getAll, type Kv, lower, parseKv, str } from "./popfile-kv";
import { DEFAULT_TF_DIR } from "./robot-roster/source";
import { openVpk } from "./tf-vpk";

const OUT = join(
	import.meta.dir,
	"../packages/game-data/src/gauntlet-map-routes.generated.ts"
);
const TEMPLATE_FILES = ["robot_standard.pop", "robot_giant.pop"] as const;
const SETTING_KEYS = [
	"RespawnWaveTime",
	"FixedRespawnWaveTime",
	"CanBotsAttackWhileInSpawnRoom",
	"EventPopfile",
	"Advanced",
] as const;

interface Output {
	action: string;
	target: string;
}

interface MapRoutes {
	busterSpots: Set<string>;
	engineerSpots: Set<string>;
	settings: [string, string][] | null;
	sniperSpots: Set<string>;
	spawns: Map<string, number>;
	spySpots: Set<string>;
	tankKilled: Map<string, number>;
	tankDropped: Map<string, number>;
	tankPaths: Map<string, number>;
	waveOutputs: Partial<Record<"init" | "start" | "done", Output>> | null;
}

function output(value: Kv | undefined): Output | null {
	const target = value ? str(get(value, "Target")) : undefined;
	const action = value ? str(get(value, "Action")) : undefined;
	return target && action ? { action, target } : null;
}

function bump(map: Map<string, number>, key: string) {
	map.set(key, (map.get(key) ?? 0) + 1);
}

function schedule(root: Kv): Kv {
	return (
		block(get(root, "WaveSchedule")) ??
		root.map(([, value]) => block(value)).find(Boolean) ??
		[]
	);
}

function readMission(routes: MapRoutes, sched: Kv) {
	if (!routes.settings) {
		routes.settings = SETTING_KEYS.flatMap((key) => {
			const value = str(get(sched, key));
			return value === undefined ? [] : [[key, value] as [string, string]];
		});
	}
	for (const [key, value] of sched) {
		if (!Array.isArray(value)) {
			continue;
		}
		if (lower(key) === "mission") {
			const objective = lower(str(get(value, "Objective")) ?? "");
			const spots = {
				destroysentries: routes.busterSpots,
				engineer: routes.engineerSpots,
				sniper: routes.sniperSpots,
				spy: routes.spySpots,
			}[objective];
			for (const where of getAll(value, "Where")) {
				if (typeof where === "string") {
					spots?.add(where);
				}
			}
			continue;
		}
		if (lower(key) !== "wave") {
			continue;
		}
		if (!routes.waveOutputs) {
			const outputs: MapRoutes["waveOutputs"] = {};
			const init = output(block(get(value, "InitWaveOutput")));
			const start = output(block(get(value, "StartWaveOutput")));
			const done = output(block(get(value, "DoneOutput")));
			if (init) outputs.init = init;
			if (start) outputs.start = start;
			if (done) outputs.done = done;
			routes.waveOutputs = outputs;
		}
		for (const spawn of getAll(value, "WaveSpawn")) {
			if (!Array.isArray(spawn)) {
				continue;
			}
			for (const where of getAll(spawn, "Where")) {
				if (typeof where === "string") {
					bump(routes.spawns, where);
				}
			}
			const tank = block(get(spawn, "Tank"));
			if (tank) {
				const node = str(get(tank, "StartingPathTrackNode"));
				if (node) bump(routes.tankPaths, node);
				const killed = output(block(get(tank, "OnKilledOutput")));
				const dropped = output(block(get(tank, "OnBombDroppedOutput")));
				if (killed) bump(routes.tankKilled, JSON.stringify(killed));
				if (dropped) bump(routes.tankDropped, JSON.stringify(dropped));
			}
		}
	}
}

function most(map: Map<string, number>): Output | null {
	const top = [...map].sort(
		(a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
	)[0];
	return top ? (JSON.parse(top[0]) as Output) : null;
}

function ranked(map: Map<string, number>) {
	const all = [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	// A spawn only one WaveSpawn of every stock mission uses is a scripted
	// one-off; the generator keeps to the map's real routes.
	const kept = all.filter(([, uses]) => uses >= 2);
	return (kept.length > 0 ? kept : all.slice(0, 1)).map(([name, uses]) => ({
		name,
		uses,
	}));
}

function templatesOf(text: string) {
	const { root } = parseKv(text);
	const templates =
		block(get(root, "Templates")) ??
		block(get(schedule(root), "Templates")) ??
		[];
	return templates.flatMap(([name, body]) => {
		if (!Array.isArray(body)) {
			return [];
		}
		const attributes = getAll(body, "Attributes").map((value) =>
			typeof value === "string" ? value : ""
		);
		return [
			{
				boss: attributes.includes("UseBossHealthBar"),
				className: str(get(body, "Class")) ?? "",
				giant: attributes.includes("MiniBoss"),
				health: Number(str(get(body, "Health")) ?? 0),
				icon: lower(str(get(body, "ClassIcon")) ?? ""),
				name,
			},
		];
	});
}

function render(
	byMap: Map<string, MapRoutes>,
	templates: ReturnType<typeof templatesOf>
): string {
	const maps = [...byMap].map(([map, routes]) => ({
		busterSpots: [...routes.busterSpots].sort(),
		engineerSpots: [...routes.engineerSpots].sort(),
		map,
		settings: routes.settings ?? [],
		sniperSpots: [...routes.sniperSpots].sort(),
		spawns: ranked(routes.spawns),
		spySpots: [...routes.spySpots].sort(),
		tankBombDropped: most(routes.tankDropped),
		tankKilled: most(routes.tankKilled),
		tankPaths: ranked(routes.tankPaths),
		waveOutputs: routes.waveOutputs ?? {},
	}));
	return [
		"// Generated by tools/gauntlet-map-routes.ts from TF2's stock population",
		"// files (tf2_misc_dir.vpk). Do not edit by hand: run the tool again.",
		"",
		'import type { GauntletMapRoutes, GauntletTemplate } from "./gauntlet-procgen-types";',
		"",
		`export const GAUNTLET_MAP_ROUTES: readonly GauntletMapRoutes[] = ${JSON.stringify(maps, null, "\t")};`,
		"",
		"/** Every robot template of robot_standard.pop and robot_giant.pop. */",
		`export const GAUNTLET_TEMPLATES: readonly GauntletTemplate[] = ${JSON.stringify(templates, null, "\t")};`,
		"",
	].join("\n");
}

function main() {
	const tfDir = process.env.TF2_TF_DIR ?? DEFAULT_TF_DIR;
	const pack = openVpk(join(tfDir, "tf2_misc_dir.vpk"));
	const read = (file: string) => {
		const bytes = pack.read(`scripts/population/${file}`);
		if (!bytes) {
			throw new Error(`tf2_misc_dir.vpk has no scripts/population/${file}`);
		}
		return bytes.toString("utf8");
	};
	const byMap = new Map<string, MapRoutes>();
	for (const mission of MVM_MISSIONS) {
		const routes = byMap.get(mission.mapId) ?? {
			busterSpots: new Set(),
			engineerSpots: new Set(),
			settings: null,
			sniperSpots: new Set(),
			spawns: new Map(),
			spySpots: new Set(),
			tankDropped: new Map(),
			tankKilled: new Map(),
			tankPaths: new Map(),
			waveOutputs: null,
		};
		byMap.set(mission.mapId, routes);
		readMission(routes, schedule(parseKv(read(`${mission.popfile}.pop`)).root));
	}
	const templates = TEMPLATE_FILES.flatMap((file) => templatesOf(read(file)));
	const text = render(byMap, templates);
	if (process.argv.includes("--check")) {
		const current = readFileSync(OUT, "utf8");
		if (current !== text) {
			console.error(`${OUT} is stale: run bun tools/gauntlet-map-routes.ts`);
			process.exit(1);
		}
		return;
	}
	writeFileSync(OUT, text);
	console.log(`wrote ${byMap.size} maps and ${templates.length} templates`);
}

main();
