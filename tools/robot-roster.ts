// Builds the robot roster from TF2's own population files: every robot a
// stock mission sends, by the name the game gives it, with its class, its
// wave icon, its health and the waves it walks in. The output is
// packages/game-data/src/mvm-robots.generated.ts.
//
//   bun tools/robot-roster.ts <folder with the stock .pop files>
//
// The .pop files come out of tf2_misc_dir.vpk (scripts/population/).

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { MVM_MISSIONS } from "../packages/game-data/src/mvm-missions";
import { type Bot, isGiant, spawners } from "./popfile-bots";
import { get, type Kv, loadTemplates, lower, str } from "./popfile-kv";

// ---------- Roster ----------

interface Sighting {
	count: number;
	support: boolean;
	waves: Set<number>;
}

interface RobotEntry {
	bot: Bot | "tank";
	classes: Map<string, number>;
	health: number;
	icons: Map<string, number>;
	missions: Map<string, Sighting>;
	scale: number;
}

const dir = process.argv[2];
if (!dir) {
	throw new Error("Pass the folder that holds the stock .pop files.");
}

const roster = new Map<string, RobotEntry>();

function slug(text: string) {
	return lower(text)
		.replaceAll(/[^a-z0-9]+/g, "-")
		.replaceAll(/^-|-$/g, "");
}

function note(
	bot: Bot | "tank",
	missionId: string,
	wave: number | null,
	count: number,
	support: boolean
) {
	const name = bot === "tank" ? "Tank" : bot.name;
	const id = slug(name);
	let entry = roster.get(id);
	if (!entry) {
		entry = {
			bot,
			classes: new Map(),
			health: 0,
			icons: new Map(),
			missions: new Map(),
			scale: 1,
		};
		roster.set(id, entry);
	}
	if (bot !== "tank") {
		entry.classes.set(
			bot.className,
			(entry.classes.get(bot.className) ?? 0) + count
		);
		entry.icons.set(bot.icon, (entry.icons.get(bot.icon) ?? 0) + count);
		entry.health = Math.max(entry.health, bot.health ?? 0);
		entry.scale = Math.max(entry.scale, bot.scale ?? 1);
		// The giant flag of the first sighting wins; a mixed name stays giant.
		if (entry.bot !== "tank" && isGiant(bot) && !isGiant(entry.bot)) {
			entry.bot = bot;
		}
	}
	const sighting = entry.missions.get(missionId) ?? {
		count: 0,
		support: true,
		waves: new Set<number>(),
	};
	sighting.count += count;
	sighting.support &&= support;
	if (wave !== null) {
		sighting.waves.add(wave);
	}
	entry.missions.set(missionId, sighting);
}

for (const mission of MVM_MISSIONS) {
	const templates = new Map<string, Kv>();
	const { schedule } = loadTemplates(dir, `${mission.popfile}.pop`, templates);
	let wave = 0;
	for (const [key, value] of schedule) {
		if (!Array.isArray(value)) {
			continue;
		}
		if (lower(key) === "wave") {
			wave += 1;
			for (const [spawnKey, spawn] of value) {
				if (lower(spawnKey) !== "wavespawn" || !Array.isArray(spawn)) {
					continue;
				}
				const total = Number(str(get(spawn, "TotalCount")) ?? 1) || 1;
				for (const { bot, share } of spawners(spawn, templates, total)) {
					note(bot, mission.id, wave, share, false);
				}
			}
		} else if (lower(key) === "mission") {
			const begin = Number(str(get(value, "BeginAtWave")) ?? 1);
			const run = Number(str(get(value, "RunForThisManyWaves")) ?? 1);
			for (const { bot } of spawners(value, templates, 1)) {
				for (let w = begin; w < begin + run; w += 1) {
					note(bot, mission.id, w, 0, true);
				}
			}
		}
	}
	// Support waves past the last real wave are not real.
	for (const entry of roster.values()) {
		const sighting = entry.missions.get(mission.id);
		if (sighting) {
			for (const w of sighting.waves) {
				if (w > wave) {
					sighting.waves.delete(w);
				}
			}
		}
	}
}

function top(map: Map<string, number>, fallback: string) {
	return [...map.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallback;
}

type Kind = "boss" | "giant" | "robot" | "support" | "tank";

const SUPPORT_NAMES = new Set(["sentry-buster"]);

const rows = [...roster.entries()].map(([id, entry]) => {
	const tank = entry.bot === "tank";
	const bot = entry.bot === "tank" ? null : entry.bot;
	const giant = bot ? isGiant(bot) : false;
	const allSupport = [...entry.missions.values()].every((s) => s.support);
	let kind: Kind = "robot";
	if (tank) {
		kind = "tank";
	} else if (SUPPORT_NAMES.has(id) || allSupport) {
		kind = "support";
	} else if (giant && entry.health >= 20_000) {
		kind = "boss";
	} else if (giant) {
		kind = "giant";
	}
	const missions = [...entry.missions.entries()]
		.map(([missionId, s]) => ({
			count: Math.round(s.count),
			missionId,
			waves: [...s.waves].sort((a, b) => a - b),
		}))
		.filter((m) => m.waves.length > 0);
	return {
		className: tank ? null : top(entry.classes, "Soldier"),
		health: tank ? 0 : entry.health,
		icon: tank ? "tank" : top(entry.icons, "soldier"),
		id,
		kind,
		missions,
		name: tank ? "Tank" : (bot as Bot).name,
	};
});

const KIND_ORDER: Kind[] = ["boss", "giant", "robot", "support", "tank"];
rows.sort(
	(a, b) =>
		KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
		b.health - a.health ||
		a.name.localeCompare(b.name)
);

const header = `// Generated by tools/robot-roster.ts from TF2's stock population files.
// Do not edit by hand: run the tool again.

import type { MvmRobotDefinition } from "./mvm-robots";

`;
const body = `export const MVM_ROBOTS_GENERATED: readonly MvmRobotDefinition[] = ${JSON.stringify(
	rows.filter((row) => row.missions.length > 0),
	null,
	"\t"
)};
`;
const out = join(
	import.meta.dir,
	"..",
	"packages",
	"game-data",
	"src",
	"mvm-robots.generated.ts"
);
writeFileSync(out, header + body);
console.log(
	`${rows.length} robots:`,
	KIND_ORDER.map((k) => `${k} ${rows.filter((r) => r.kind === k).length}`).join(
		", "
	)
);
console.log("icons:", [...new Set(rows.map((r) => r.icon))].sort().join(" "));
