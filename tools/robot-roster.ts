// Builds the robot roster from TF2's own population files: every robot a
// stock mission sends, by the name the game gives it, with its class, its
// wave icon, its health and the waves it walks in. The output is
// packages/game-data/src/mvm-robots.generated.ts.
//
//   bun tools/robot-roster.ts <folder with the stock .pop files>
//
// The .pop files come out of tf2_misc_dir.vpk (scripts/population/).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { MVM_MISSIONS } from "../packages/game-data/src/mvm-missions";

type Kv = [string, KvValue][];
type KvValue = string | Kv;

// ---------- Valve KeyValues ----------

function tokenize(text: string): string[] {
	const tokens: string[] = [];
	let i = 0;
	while (i < text.length) {
		const c = text[i] as string;
		if (/\s/.test(c)) {
			i += 1;
		} else if (c === "/" && text[i + 1] === "/") {
			while (i < text.length && text[i] !== "\n") {
				i += 1;
			}
		} else if (c === "{" || c === "}") {
			tokens.push(c);
			i += 1;
		} else if (c === '"') {
			let j = i + 1;
			while (j < text.length && text[j] !== '"') {
				j += 1;
			}
			tokens.push(text.slice(i + 1, j));
			i = j + 1;
		} else if (c === "[") {
			// A platform condition such as [$X360]: ignored.
			while (i < text.length && text[i] !== "]") {
				i += 1;
			}
			i += 1;
		} else {
			let j = i;
			while (j < text.length && !/[\s{}"]/.test(text[j] as string)) {
				j += 1;
			}
			tokens.push(text.slice(i, j));
			i = j;
		}
	}
	return tokens;
}

function parseBlock(tokens: string[], start: number): [Kv, number] {
	const out: Kv = [];
	let i = start;
	while (i < tokens.length) {
		const key = tokens[i] as string;
		if (key === "}") {
			return [out, i + 1];
		}
		const next = tokens[i + 1];
		if (next === "{") {
			const [child, end] = parseBlock(tokens, i + 2);
			out.push([key, child]);
			i = end;
		} else {
			out.push([key, next ?? ""]);
			i += 2;
		}
	}
	return [out, i];
}

function parseKv(text: string): { bases: string[]; root: Kv } {
	const bases = [...text.matchAll(/^\s*#base\s+"?([^"\s]+)"?/gim)].map((m) =>
		(m[1] as string).toLowerCase()
	);
	const body = text.replaceAll(/^\s*#base.*$/gim, "");
	return { bases, root: parseBlock(tokenize(body), 0)[0] };
}

const lower = (s: string) => s.toLowerCase();
const get = (kv: Kv, key: string) =>
	kv.find(([k]) => lower(k) === lower(key))?.[1];
const getAll = (kv: Kv, key: string) =>
	kv.filter(([k]) => lower(k) === lower(key)).map(([, v]) => v);
const str = (v: KvValue | undefined) => (typeof v === "string" ? v : undefined);
const block = (v: KvValue | undefined) => (Array.isArray(v) ? v : undefined);

// ---------- Robots ----------

interface Bot {
	attributes: string[];
	className: string;
	health: number | null;
	icon: string;
	items: string[];
	name: string;
	scale: number | null;
	skill: string | null;
}

const CLASS_NAMES: Record<string, string> = {
	demoman: "Demoman",
	engineer: "Engineer",
	heavy: "Heavy",
	heavyweapons: "Heavy",
	medic: "Medic",
	pyro: "Pyro",
	scout: "Scout",
	sniper: "Sniper",
	soldier: "Soldier",
	spy: "Spy",
};

const DEFAULT_HEALTH: Record<string, number> = {
	Demoman: 175,
	Engineer: 125,
	Heavy: 300,
	Medic: 150,
	Pyro: 175,
	Scout: 125,
	Sniper: 125,
	Soldier: 200,
	Spy: 125,
};

function resolveBot(raw: Kv, templates: Map<string, Kv>, depth = 0): Bot {
	const templateName = str(get(raw, "Template"));
	const base: Bot =
		templateName && depth < 6 && templates.has(lower(templateName))
			? resolveBot(
					templates.get(lower(templateName)) as Kv,
					templates,
					depth + 1
				)
			: {
					attributes: [],
					className: "",
					health: null,
					icon: "",
					items: [],
					name: "",
					scale: null,
					skill: null,
				};
	const className = str(get(raw, "Class"));
	const klass = className
		? (CLASS_NAMES[lower(className)] ?? className)
		: base.className;
	const health = str(get(raw, "Health"));
	const scale = str(get(raw, "Scale"));
	// Gate bots keep their attributes in EventChangeAttributes > Default.
	const events = block(get(raw, "EventChangeAttributes"));
	const defaults = events ? block(get(events, "Default")) : undefined;
	return {
		attributes: [
			...base.attributes,
			...getAll(raw, "Attributes").filter((v) => typeof v === "string"),
			...(defaults ?? [])
				.filter(([k, v]) => lower(k) === "attributes" && typeof v === "string")
				.map(([, v]) => v),
		] as string[],
		className: klass,
		health: health ? Number(health) : base.health,
		icon: str(get(raw, "ClassIcon")) ?? base.icon,
		items: [
			...base.items,
			...(getAll(raw, "Item").filter((v) => typeof v === "string") as string[]),
		],
		name: str(get(raw, "Name")) ?? base.name,
		scale: scale ? Number(scale) : base.scale,
		skill: str(get(raw, "Skill")) ?? base.skill,
	};
}

function finishBot(bot: Bot): Bot {
	const className = bot.className || "Soldier";
	let name = (bot.name || className).trim().replaceAll(/\s+/g, " ");
	// An unnamed giant shows its plain class name in the kill feed; in the
	// book it is the giant of that class, not the small robot.
	if (isGiant(bot) && lower(name) in CLASS_NAMES) {
		name = `Giant ${className}`;
	}
	return {
		...bot,
		className,
		health: bot.health ?? DEFAULT_HEALTH[className] ?? 125,
		icon: lower(
			bot.icon || (className === "Demoman" ? "demo" : className.toLowerCase())
		),
		name,
	};
}

/** Every spawner inside one spawner block: TFBot, Tank, Squad, RandomChoice,
 * Mob. Each comes back with its share of the block's count. */
function spawners(
	kv: Kv,
	templates: Map<string, Kv>,
	share: number
): { bot: Bot | "tank"; share: number }[] {
	const out: { bot: Bot | "tank"; share: number }[] = [];
	const kids = kv.filter(
		([k, v]) =>
			["tfbot", "tank", "squad", "randomchoice", "mob"].includes(lower(k)) &&
			Array.isArray(v)
	);
	for (const [key, value] of kids) {
		const body = value as Kv;
		switch (lower(key)) {
			case "tfbot":
				out.push({ bot: finishBot(resolveBot(body, templates)), share });
				break;
			case "tank":
				out.push({ bot: "tank", share });
				break;
			case "squad": {
				// Each squad spawn sends every member once.
				const members = spawners(body, templates, 1);
				const size = Math.max(1, members.length);
				for (const member of members) {
					out.push({ bot: member.bot, share: (share * member.share) / size });
				}
				break;
			}
			case "randomchoice": {
				const options = spawners(body, templates, 1);
				for (const option of options) {
					out.push({
						bot: option.bot,
						share: (share * option.share) / Math.max(1, options.length),
					});
				}
				break;
			}
			case "mob":
				out.push(...spawners(body, templates, share));
				break;
			default:
				break;
		}
	}
	return out;
}

function loadTemplates(dir: string, file: string, into: Map<string, Kv>) {
	const { bases, root } = parseKv(readFileSync(join(dir, file), "utf8"));
	for (const base of bases) {
		loadTemplates(dir, base, into);
	}
	const schedule = block(get(root, "WaveSchedule")) ?? root;
	const templates = block(get(schedule, "Templates"));
	for (const [name, body] of templates ?? []) {
		if (Array.isArray(body)) {
			into.set(lower(name), body);
		}
	}
	return { root, schedule };
}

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

function isGiant(bot: Bot) {
	return (
		bot.attributes.some((a) => lower(a) === "miniboss") ||
		(bot.scale ?? 1) >= 1.5
	);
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
