// Reads a generated Gauntlet popfile back (Valve KeyValues, as TF2 reads it)
// and lists what is wrong with it: the tests check every rendered mission
// with it, so a popfile the API serves always parses and only names what the
// map and TF2's robot templates have.

import { gauntletTemplate } from "./gauntlet-procgen-catalog";
import type { GauntletMapRoutes } from "./gauntlet-procgen-types";

export type PopKv = [string, string | PopKv][];

function tokens(text: string): string[] {
	const list: string[] = [];
	let index = 0;
	while (index < text.length) {
		const char = text[index] as string;
		if (/\s/.test(char)) {
			index += 1;
		} else if (char === "/" && text[index + 1] === "/") {
			while (index < text.length && text[index] !== "\n") index += 1;
		} else if (char === "#" && (index === 0 || text[index - 1] === "\n")) {
			while (index < text.length && text[index] !== "\n") index += 1;
		} else if (char === "{" || char === "}") {
			list.push(char);
			index += 1;
		} else if (char === '"') {
			const end = text.indexOf('"', index + 1);
			if (end < 0) {
				throw new Error("unclosed quote");
			}
			list.push(text.slice(index + 1, end));
			index = end + 1;
		} else {
			let end = index;
			while (end < text.length && !/[\s{}"]/.test(text[end] as string))
				end += 1;
			list.push(text.slice(index, end));
			index = end;
		}
	}
	return list;
}

/** A popfile's KeyValues; throws when braces or quotes do not close. */
export function parsePopKv(text: string): PopKv {
	const list = tokens(text);
	let at = 0;
	const block = (top: boolean): PopKv => {
		const kv: PopKv = [];
		while (at < list.length) {
			const key = list[at++] as string;
			if (key === "}") {
				if (top) throw new Error("unexpected }");
				return kv;
			}
			if (key === "{") throw new Error("unexpected {");
			const value = list[at++];
			if (value === undefined) throw new Error(`no value for ${key}`);
			if (value === "{") {
				kv.push([key, block(false)]);
			} else if (value === "}") {
				throw new Error(`no value for ${key}`);
			} else {
				kv.push([key, value]);
			}
		}
		if (!top) throw new Error("unclosed {");
		return kv;
	};
	return block(true);
}

const lower = (text: string) => text.toLowerCase();
const all = (kv: PopKv, key: string) =>
	kv.filter(([name]) => lower(name) === lower(key)).map(([, value]) => value);
const one = (kv: PopKv, key: string) => all(kv, key)[0];
const blocks = (kv: PopKv, key: string) =>
	all(kv, key).filter((value): value is PopKv => Array.isArray(value));

const SPAWN_KEYS = new Set(
	[
		"Name",
		"Where",
		"TotalCount",
		"MaxActive",
		"SpawnCount",
		"WaitBeforeStarting",
		"WaitBetweenSpawns",
		"WaitForAllDead",
		"TotalCurrency",
		"TFBot",
		"Tank",
	].map(lower)
);

/** What is wrong with a generated popfile for its map; empty when nothing. */
export function checkGauntletPopfile(
	text: string,
	routes: GauntletMapRoutes
): string[] {
	const problems: string[] = [];
	let root: PopKv;
	try {
		root = parsePopKv(text);
	} catch (error) {
		return [`does not parse: ${(error as Error).message}`];
	}
	const schedule = blocks(root, "WaveSchedule");
	if (root.length !== 1 || schedule.length !== 1) {
		return ["the file must hold one WaveSchedule"];
	}
	const body = schedule[0] as PopKv;
	const spawns = new Set(routes.spawns.map((entry) => entry.name));
	const paths = new Set(routes.tankPaths.map((entry) => entry.name));
	const spots = new Set([
		...spawns,
		...routes.busterSpots,
		...routes.sniperSpots,
		...routes.spySpots,
		...routes.engineerSpots,
	]);
	const template = (bot: PopKv, where: string) => {
		const name = one(bot, "Template");
		if (typeof name === "string" && !gauntletTemplate(name)) {
			problems.push(`${where}: no template ${name}`);
		}
		if (typeof name !== "string" && typeof one(bot, "Class") !== "string") {
			problems.push(`${where}: a robot needs a Template or a Class`);
		}
	};
	for (const mission of blocks(body, "Mission")) {
		for (const where of all(mission, "Where")) {
			if (typeof where !== "string" || !spots.has(where)) {
				problems.push(
					`Mission: ${String(where)} is not a spot of ${routes.map}`
				);
			}
		}
		template(blocks(mission, "TFBot")[0] ?? [], "Mission");
	}
	const waves = blocks(body, "Wave");
	if (waves.length === 0) {
		problems.push("no waves");
	}
	for (const [index, wave] of waves.entries()) {
		const label = `wave ${index + 1}`;
		const names = new Set<string>();
		const groups = blocks(wave, "WaveSpawn");
		if (groups.length === 0) {
			problems.push(`${label}: no WaveSpawn`);
		}
		let counted = 0;
		for (const spawn of groups) {
			const name = String(one(spawn, "Name"));
			// A Support group spawns without end and is left off the wave
			// bar: a wave of one never shows its robots and never runs dry
			// (#57). Every group must be a finite TotalCount.
			if (one(spawn, "Support") !== undefined) {
				problems.push(
					`${label} ${name}: Support spawns without end, off the wave bar`
				);
			}
			counted += Number(one(spawn, "TotalCount")) || 0;
			for (const [key] of spawn) {
				if (!SPAWN_KEYS.has(lower(key))) {
					problems.push(`${label} ${name}: unknown key ${key}`);
				}
			}
			for (const key of [
				"TotalCount",
				"MaxActive",
				"SpawnCount",
				"TotalCurrency",
			]) {
				if (!/^\d+$/.test(String(one(spawn, key)))) {
					problems.push(`${label} ${name}: ${key} is not a whole number`);
				}
			}
			const waitFor = one(spawn, "WaitForAllDead");
			if (typeof waitFor === "string" && !names.has(waitFor)) {
				problems.push(`${label} ${name}: waits for unknown ${waitFor}`);
			}
			const tank = blocks(spawn, "Tank")[0];
			if (tank) {
				const path = one(tank, "StartingPathTrackNode");
				if (typeof path !== "string" || !paths.has(path)) {
					problems.push(`${label} ${name}: ${String(path)} is not a tank path`);
				}
			} else {
				const where = one(spawn, "Where");
				if (typeof where !== "string" || !spawns.has(where)) {
					problems.push(`${label} ${name}: ${String(where)} is not a spawn`);
				}
				template(blocks(spawn, "TFBot")[0] ?? [], `${label} ${name}`);
			}
			names.add(name);
		}
		if (groups.length > 0 && counted === 0) {
			problems.push(`${label}: no robot for the wave bar to count`);
		}
	}
	return problems;
}
