// The robot roster out of TF2's own population files: every robot a stock
// mission sends, by the name the game gives it, with its class, its wave
// icon, its health, the waves it walks in and its loadout. One name can come
// with different classes, icons, health or loadouts, even in one mission
// (TF2 matches no case in names: the Chief "Giant Heal-On-Kill Heavy" and the
// gate bot "Giant Heal-on-Kill Heavy" are one name): each is voted by how
// many of it come, the most common wins. Health is the usual spawn's, with
// the highest kept as maxHealth when some spawn has more, and the kind (boss
// or giant) follows the usual spawn. The loadouts that lose stay in the row
// as variants with the missions that send them, and each mission's row
// keeps that mission's own usual and highest health and its icon.
// tools/robot-roster.ts writes the result; the roster's staleness check
// (packages/game-data/tests/mvm-robot-roster.test.ts) builds it again.

import type { MvmMissionDefinition } from "../../packages/game-data/src/mvm-missions";
import {
	BOSS_HEALTH,
	type MvmRobotDefinition,
	type MvmRobotLoadout,
	type MvmRobotLoadoutVariant,
	type MvmRobotSighting,
} from "../../packages/game-data/src/mvm-robots";
import { type Bot, isGiant, spawners } from "../popfile-bots";
import {
	get,
	type Kv,
	loadTemplates,
	lower,
	type PopReader,
	str,
} from "../popfile-kv";
/** The loadout TF2 gives a bot at spawn (robot-loadout.ts resolveLoadout). */
export type ResolveLoadout = (bot: Bot) => MvmRobotLoadout;

/** How a spawn comes: a WaveSpawn with a TotalCount it stops at, one that
 * never stops (unlimited Support), or a support timer (a Mission block). */
type Arrival = "limited" | "endless" | "timer";

/** Health by how many come with it, and in how many spawns (which decides
 * for the ones that come endlessly and count none). */
type HealthVotes = Map<number, { count: number; spawns: number }>;

interface Sighting {
	/** How many come from spawns that stop: endless ones count none. */
	count: number;
	/** Some come endlessly: unlimited Support or a support timer. */
	endless: boolean;
	healths: HealthVotes;
	icons: Map<string, number>;
	/** Every one comes on a support timer. */
	timerOnly: boolean;
	waves: Set<number>;
}

interface LoadoutVote {
	className: string;
	count: number;
	loadout: MvmRobotLoadout;
	missions: Set<string>;
	sightings: number;
}

interface RobotEntry {
	bot: Bot | "tank";
	classes: Map<string, number>;
	healths: HealthVotes;
	icons: Map<string, number>;
	loadouts: Map<string, LoadoutVote>;
	missions: Map<string, Sighting>;
}

type Kind = MvmRobotDefinition["kind"];

const SUPPORT_NAMES = new Set(["sentry-buster"]);
const KIND_ORDER: Kind[] = ["boss", "giant", "robot", "support", "tank"];

export function slug(text: string) {
	return lower(text)
		.replaceAll(/[^a-z0-9]+/g, "-")
		.replaceAll(/^-|-$/g, "");
}

function addVote(map: Map<string, number>, key: string, count: number) {
	map.set(key, (map.get(key) ?? 0) + count);
}

function addHealth(votes: HealthVotes, health: number, count: number) {
	const vote = votes.get(health) ?? { count: 0, spawns: 0 };
	vote.count += count;
	vote.spawns += 1;
	votes.set(health, vote);
}

/** The usual health (most come with it; then most spawns; then the higher)
 * and the highest. */
function healthOf(votes: HealthVotes): { most: number; usual: number } {
	const ranked = [...votes.entries()].sort(
		([ha, a], [hb, b]) => b.count - a.count || b.spawns - a.spawns || hb - ha
	);
	return {
		most: Math.max(0, ...votes.keys()),
		usual: ranked[0]?.[0] ?? 0,
	};
}

/** The health fields of a row or a mission's row. */
function healthFields(votes: HealthVotes): {
	health: number;
	maxHealth?: number;
} {
	const { most, usual } = healthOf(votes);
	return most > usual ? { health: usual, maxHealth: most } : { health: usual };
}

function top(map: Map<string, number>, fallback: string) {
	return [...map.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallback;
}

/** Most spawns first, then most sightings; the first seen wins a tie. */
function byVotes(a: LoadoutVote, b: LoadoutVote) {
	return b.count - a.count || b.sightings - a.sightings;
}

function loadoutsOf(
	entry: RobotEntry,
	className: string
): { loadout: MvmRobotLoadout | null; variants?: MvmRobotLoadoutVariant[] } {
	const votes = [...entry.loadouts.values()]
		.filter((vote) => vote.className === className)
		.sort(byVotes);
	const [winner, ...rest] = votes;
	if (!winner) {
		return { loadout: null };
	}
	return rest.length === 0
		? { loadout: winner.loadout }
		: {
				loadout: winner.loadout,
				variants: rest.map((vote) => ({
					loadout: vote.loadout,
					missionIds: [...vote.missions].sort(),
				})),
			};
}

/** Counts one sighting of a robot's class, icon, health and loadout. */
function tally(
	entry: RobotEntry,
	bot: Bot,
	missionId: string,
	count: number,
	resolve: ResolveLoadout
) {
	addVote(entry.classes, bot.className, count);
	addVote(entry.icons, bot.icon, count);
	addHealth(entry.healths, bot.health ?? 0, count);
	// The giant flag of the first sighting wins; a mixed name stays giant.
	if (entry.bot !== "tank" && isGiant(bot) && !isGiant(entry.bot)) {
		entry.bot = bot;
	}
	const loadout = resolve(bot);
	const key = JSON.stringify(loadout);
	const vote = entry.loadouts.get(key) ?? {
		className: bot.className,
		count: 0,
		loadout,
		missions: new Set<string>(),
		sightings: 0,
	};
	vote.count += count;
	vote.sightings += 1;
	vote.missions.add(missionId);
	entry.loadouts.set(key, vote);
}

type Seen = (
	bot: Bot | "tank",
	wave: number,
	count: number,
	arrival: Arrival
) => void;

/** Every spawn of a mission's waves and support timers, in order. Answers
 * how many waves it has. */
function walkSchedule(
	schedule: Kv,
	templates: Map<string, Kv>,
	seen: Seen
): number {
	let wave = 0;
	for (const [key, value] of schedule) {
		if (!Array.isArray(value)) {
			continue;
		}
		if (lower(key) === "wave") {
			wave += 1;
			walkWave(value, templates, wave, seen);
		} else if (lower(key) === "mission") {
			walkSupport(value, templates, seen);
		}
	}
	return wave;
}

/** Every robot one wave's WaveSpawns send, with its share of their count.
 * Unlimited Support never ends, so it counts none (as in
 * tools/mission-waves.ts); Support Limited counts its TotalCount. */
function walkWave(
	value: Kv,
	templates: Map<string, Kv>,
	wave: number,
	seen: Seen
) {
	for (const [spawnKey, spawn] of value) {
		if (lower(spawnKey) !== "wavespawn" || !Array.isArray(spawn)) {
			continue;
		}
		const support = str(get(spawn, "Support"));
		const endless = support !== undefined && lower(support) !== "limited";
		const total = endless ? 0 : Number(str(get(spawn, "TotalCount")) ?? 1) || 1;
		for (const { bot, share } of spawners(spawn, templates, total)) {
			seen(bot, wave, share, endless ? "endless" : "limited");
		}
	}
}

/** The robots a support timer (Mission block) sends, in every wave it runs. */
function walkSupport(value: Kv, templates: Map<string, Kv>, seen: Seen) {
	const begin = Number(str(get(value, "BeginAtWave")) ?? 1);
	const run = Number(str(get(value, "RunForThisManyWaves")) ?? 1);
	for (const { bot } of spawners(value, templates, 1)) {
		for (let w = begin; w < begin + run; w += 1) {
			seen(bot, w, 0, "timer");
		}
	}
}

/** One roster row out of everything seen of a name. */
function rowOf(id: string, entry: RobotEntry): MvmRobotDefinition {
	const tank = entry.bot === "tank";
	const bot = entry.bot === "tank" ? null : entry.bot;
	const giant = bot ? isGiant(bot) : false;
	const health = tank ? { health: 0 } : healthFields(entry.healths);
	const allSupport = [...entry.missions.values()].every((s) => s.timerOnly);
	let kind: Kind = "robot";
	if (tank) {
		kind = "tank";
	} else if (SUPPORT_NAMES.has(id) || allSupport) {
		kind = "support";
	} else if (giant && health.health >= BOSS_HEALTH) {
		kind = "boss";
	} else if (giant) {
		kind = "giant";
	}
	const className = tank ? null : top(entry.classes, "Soldier");
	const { loadout, variants } = className
		? loadoutsOf(entry, className)
		: { loadout: null };
	return {
		className,
		...health,
		icon: tank ? "tank" : top(entry.icons, "soldier"),
		id,
		kind,
		loadout,
		...(variants ? { loadoutVariants: variants } : {}),
		missions: [...entry.missions.entries()]
			.map(
				([missionId, s]): MvmRobotSighting => ({
					count: Math.round(s.count),
					...(tank ? { health: 0 } : healthFields(s.healths)),
					icon: tank ? "tank" : top(s.icons, "soldier"),
					missionId,
					...(s.endless ? { support: true as const } : {}),
					waves: [...s.waves].sort((a, b) => a - b),
				})
			)
			.filter((m) => m.waves.length > 0),
		name: tank ? "Tank" : (bot as Bot).name,
	};
}

export function buildRoster(
	missions: readonly Pick<MvmMissionDefinition, "id" | "popfile">[],
	read: PopReader,
	resolve: ResolveLoadout
): MvmRobotDefinition[] {
	const roster = new Map<string, RobotEntry>();

	function note(
		bot: Bot | "tank",
		missionId: string,
		wave: number,
		count: number,
		arrival: Arrival
	) {
		const name = bot === "tank" ? "Tank" : bot.name;
		const id = slug(name);
		let entry = roster.get(id);
		if (!entry) {
			entry = {
				bot,
				classes: new Map(),
				healths: new Map(),
				icons: new Map(),
				loadouts: new Map(),
				missions: new Map(),
			};
			roster.set(id, entry);
		}
		if (bot !== "tank") {
			tally(entry, bot, missionId, count, resolve);
		}
		const sighting = entry.missions.get(missionId) ?? {
			count: 0,
			endless: false,
			healths: new Map(),
			icons: new Map(),
			timerOnly: true,
			waves: new Set<number>(),
		};
		sighting.count += count;
		sighting.endless ||= arrival !== "limited";
		sighting.timerOnly &&= arrival === "timer";
		if (bot !== "tank") {
			addHealth(sighting.healths, bot.health ?? 0, count);
			addVote(sighting.icons, bot.icon, count);
		}
		sighting.waves.add(wave);
		entry.missions.set(missionId, sighting);
	}

	for (const mission of missions) {
		const templates = new Map<string, Kv>();
		const { schedule } = loadTemplates(
			read,
			`${mission.popfile}.pop`,
			templates
		);
		const wave = walkSchedule(schedule, templates, (bot, w, count, arrival) =>
			note(bot, mission.id, w, count, arrival)
		);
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

	const rows = [...roster.entries()].map(([id, entry]) => rowOf(id, entry));

	rows.sort(
		(a, b) =>
			KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
			b.health - a.health ||
			a.name.localeCompare(b.name)
	);
	return rows.filter((row) => row.missions.length > 0);
}

/** One line per kind, for the tool's log. */
export function rosterSummary(rows: readonly MvmRobotDefinition[]): string {
	return `${rows.length} robots: ${KIND_ORDER.map(
		(k) => `${k} ${rows.filter((r) => r.kind === k).length}`
	).join(", ")}`;
}

/** JSON with every object's keys in order, so two rows compare by value
 * whatever order their keys were written in (Biome sorts the file's). */
function canonical(value: unknown): string {
	return JSON.stringify(value, (_key, inner: unknown) =>
		inner && typeof inner === "object" && !Array.isArray(inner)
			? Object.fromEntries(
					Object.entries(inner).sort(([a], [b]) => a.localeCompare(b))
				)
			: inner
	);
}

/** The robots whose rows differ between two rosters, by id, with what
 * differs; empty when they are the same. */
export function rosterDifferences(
	built: readonly MvmRobotDefinition[],
	committed: readonly MvmRobotDefinition[]
): string[] {
	const byId = new Map(committed.map((row) => [row.id, row]));
	const out: string[] = [];
	for (const row of built) {
		const other = byId.get(row.id);
		byId.delete(row.id);
		if (!other) {
			out.push(`${row.id}: not in the committed roster`);
			continue;
		}
		const keys = new Set([...Object.keys(row), ...Object.keys(other)]);
		const differs = [...keys].filter(
			(key) =>
				canonical(row[key as keyof MvmRobotDefinition]) !==
				canonical(other[key as keyof MvmRobotDefinition])
		);
		if (differs.length > 0) {
			out.push(`${row.id}: ${differs.sort().join(", ")} differ`);
		}
	}
	for (const id of byId.keys()) {
		out.push(`${id}: no longer in TF2's files`);
	}
	const order = (rows: readonly MvmRobotDefinition[]) =>
		rows.map((row) => row.id).join();
	if (out.length === 0 && order(built) !== order(committed)) {
		out.push("the order differs");
	}
	return out;
}
