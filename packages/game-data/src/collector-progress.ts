// The Collector level on the server side: the points a merc's Collector's
// Book is worth, counted from what game servers report, by the same rules as
// the site's Book (apps/web collector-book.tsx) and the point values and
// level curve in collector-level.ts.
//
// What counts, and for how much (COLLECTOR_POINTS):
// - every season contract completed: a medal;
// - every season grade reached (season level 1, 26, 51, 76): its badge shell;
// - every spell token held, and every weapon imprint bought;
// - every upgrade token held, one mount per kind, tier and class or slot,
//   worth more the higher the tier;
// - every map with a mission cleared: its stamp, plus a bonus once every
//   mission on the map is cleared (Mann Co., Attack on Teufort and Workshop
//   maps alike; an AOT mission on either side);
// - every robot of the roster, or of the robots only AOT has, collected:
//   met in a game (it arrived on the merc's wave, or the merc damaged one),
//   by kind, boss to support. Destroying them is counted apart. Clearing a
//   mission does not collect the robots it sends;
// - every Halloween boss met, and more once it is defeated
//   (halloween-bosses.ts).
//
// Milestone levels give a title. A milestone, once reached, is kept, even if
// the points drop later (tokens leave the Book when they are spent).

import { AOT_ONLY_ROBOTS } from "./aot-robots";
import { AOT_BOOK_ROUTES } from "./aot-routes";
import {
	COLLECTOR_MILESTONES,
	COLLECTOR_POINTS,
	type CollectorLevelState,
	type CollectorMilestone,
	collectorLevel,
} from "./collector-level";
import { halloweenBossPoints, isHalloweenBossId } from "./halloween-bosses";
import { positiveWhole } from "./lib/numbers";
import { MVM_MISSIONS } from "./mvm-missions";
import { MVM_ROBOTS_GENERATED } from "./mvm-robots.generated";
import { currentRobotId } from "./robot-log";
import { WORKSHOP_MISSIONS } from "./workshop";

/** The season levels where a grade's badge shell is pinned in the Book. */
export const COLLECTOR_GRADE_LEVELS = [1, 26, 51, 76] as const;

/** Upgrade token tiers, lowest first, as TOKEN_TIERS lists them. */
export const COLLECTOR_TOKEN_TIERS = [
	"freelance",
	"mercenary",
	"commando",
	"elite",
] as const;

const TOKEN_CLASSES = new Set([
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
]);
const TOKEN_SLOTS = new Set(["primary", "secondary", "melee"]);

/** What a merc's Book holds, as far as the Collector level needs it. */
export interface CollectorInputs {
	/** Halloween bosses in the merc's log, with the times each went down. */
	bosses: Iterable<{ defeated: number; id: string }>;
	/** Missions cleared, as run mission ids or population file names. */
	clearedMissionIds: Iterable<string>;
	/** Different weapon imprints bought. */
	imprints: number;
	/** Robots the game servers reported in the merc's robot log, with the
	 * times the merc met and helped destroy each. Meeting one collects it. */
	logged: Iterable<LoggedCollectorRobot>;
	/** Season contracts completed. */
	medals: number;
	/** The merc's season level. */
	seasonLevel: number;
	/** Different spell tokens held. */
	spells: number;
	/** Upgrade token keys held, "class:elite:pyro" or "weapon:mercenary:melee". */
	tokens: Iterable<string>;
}

/** A robot in a merc's robot log, as the Collector level reads it. */
export interface LoggedCollectorRobot {
	destroyed: number;
	giant: boolean;
	id: string;
	seen: number;
}

/** The robots a merc has collected: met, or destroyed (a robot can be logged
 * as destroyed and never seen). The roster lists a giant with no name of its
 * own as "giant-<class>". */
function collectedRobotIds(
	logged: Iterable<LoggedCollectorRobot>
): Set<string> {
	const collected = new Set<string>();
	for (const robot of logged) {
		if (!(robot.seen > 0 || robot.destroyed > 0)) {
			continue;
		}
		const id = currentRobotId(robot.id);
		const giantId = `giant-${id}`;
		collected.add(robot.giant && ROSTER_IDS.has(giantId) ? giantId : id);
	}
	return collected;
}

/** Points by chapter, for the API answer and for tests. */
export interface CollectorBreakdown {
	bosses: number;
	grades: number;
	imprints: number;
	medals: number;
	robots: number;
	spells: number;
	stamps: number;
	tokens: number;
}

/** A run reports its mission as the population file name in this form. */
function missionKey(id: string): string {
	return id.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-");
}

/** Every map's missions, Mann Co., Attack on Teufort (both sides load one
 * file) and Workshop, keyed as runs report them. */
const MAP_MISSIONS: ReadonlyMap<string, readonly string[]> = (() => {
	const maps = new Map<string, string[]>();
	for (const mission of [
		...MVM_MISSIONS,
		...WORKSHOP_MISSIONS,
		...AOT_BOOK_ROUTES,
	]) {
		const list = maps.get(mission.mapId) ?? [];
		const key = missionKey(mission.popfile);
		if (!list.includes(key)) {
			list.push(key);
		}
		maps.set(mission.mapId, list);
	}
	return maps;
})();

/** Every robot the Book files: the stock roster, then the robots only AOT
 * has. */
const BOOK_ROSTER = [...MVM_ROBOTS_GENERATED, ...AOT_ONLY_ROBOTS];

const ROSTER_IDS: ReadonlySet<string> = new Set(
	BOOK_ROSTER.map((robot) => robot.id)
);

/** The tier index of a held token key, or -1 for a key the Book has no mount for. */
export function collectorTokenTier(key: string): number {
	const [kind, tier, identity] = key.split(":");
	if (
		!(
			(kind === "class" && identity && TOKEN_CLASSES.has(identity)) ||
			(kind === "weapon" && identity && TOKEN_SLOTS.has(identity))
		)
	) {
		return -1;
	}
	return COLLECTOR_TOKEN_TIERS.indexOf(
		tier as (typeof COLLECTOR_TOKEN_TIERS)[number]
	);
}

/** Points per thing, COLLECTOR_POINTS' shape (Admin's: collectorPointsWith). */
export interface CollectorPointsTable {
	grade: number;
	imprint: number;
	medal: number;
	robot: Readonly<Record<keyof typeof COLLECTOR_POINTS.robot, number>>;
	spell: number;
	stamp: number;
	stampComplete: number;
	token: readonly number[];
}

/** The points of every chapter of a merc's Book. */
export function collectorBreakdown(
	inputs: CollectorInputs,
	points: CollectorPointsTable = COLLECTOR_POINTS
): CollectorBreakdown {
	const COLLECTOR_POINTS = points;
	const cleared = new Set<string>();
	for (const id of inputs.clearedMissionIds) {
		cleared.add(missionKey(id));
	}

	let stamps = 0;
	for (const missions of MAP_MISSIONS.values()) {
		const done = missions.filter((key) => cleared.has(key)).length;
		if (done > 0) {
			stamps += COLLECTOR_POINTS.stamp;
			if (done === missions.length) {
				stamps += COLLECTOR_POINTS.stampComplete;
			}
		}
	}

	const collected = collectedRobotIds(inputs.logged);
	let robots = 0;
	for (const robot of BOOK_ROSTER) {
		if (collected.has(robot.id)) {
			robots += COLLECTOR_POINTS.robot[robot.kind];
		}
	}

	const level = positiveWhole(inputs.seasonLevel);
	const grades =
		COLLECTOR_GRADE_LEVELS.filter((start) => level >= start).length *
		COLLECTOR_POINTS.grade;

	const mounts = new Set<string>();
	let tokens = 0;
	for (const key of inputs.tokens) {
		const tier = collectorTokenTier(key);
		if (tier >= 0 && !mounts.has(key)) {
			mounts.add(key);
			tokens += COLLECTOR_POINTS.token[tier] ?? 0;
		}
	}

	return {
		bosses: halloweenBossPoints(inputs.bosses),
		grades,
		imprints: positiveWhole(inputs.imprints) * COLLECTOR_POINTS.imprint,
		medals: positiveWhole(inputs.medals) * COLLECTOR_POINTS.medal,
		robots,
		spells: positiveWhole(inputs.spells) * COLLECTOR_POINTS.spell,
		stamps,
		tokens,
	};
}

/**
 * The robots, map stamps and defeated Halloween bosses a merc's Book holds,
 * by id, for checking what a merc may feature on their profile. Same rules as
 * `collectorBreakdown`. A boss is a trophy: only a defeated one counts here.
 */
export function collectorOwned(inputs: CollectorInputs): {
	bosses: Set<string>;
	robots: Set<string>;
	stamps: Set<string>;
} {
	const bosses = new Set<string>();
	for (const boss of inputs.bosses) {
		if (boss.defeated > 0 && isHalloweenBossId(boss.id)) {
			bosses.add(boss.id);
		}
	}
	const cleared = new Set<string>();
	for (const id of inputs.clearedMissionIds) {
		cleared.add(missionKey(id));
	}
	const stamps = new Set<string>();
	for (const [mapId, missions] of MAP_MISSIONS) {
		if (missions.some((key) => cleared.has(key))) {
			stamps.add(mapId);
		}
	}
	const collected = collectedRobotIds(inputs.logged);
	const robots = new Set<string>();
	for (const robot of BOOK_ROSTER) {
		if (collected.has(robot.id)) {
			robots.add(robot.id);
		}
	}
	return { bosses, robots, stamps };
}

export function collectorPoints(breakdown: CollectorBreakdown): number {
	return (
		breakdown.bosses +
		breakdown.grades +
		breakdown.imprints +
		breakdown.medals +
		breakdown.robots +
		breakdown.spells +
		breakdown.stamps +
		breakdown.tokens
	);
}

/** A merc's Collector level, as the API answers it. */
export interface CollectorStanding extends CollectorLevelState {
	breakdown: CollectorBreakdown;
	/** Level 50 reached: the name shows in Collector's red. */
	collectorsRed: boolean;
	/** Milestone levels reached, kept once reached, lowest first. */
	milestones: number[];
	steamId: string | null;
	/** Every milestone title earned, lowest first. */
	titles: string[];
}

/** The milestones a level reaches. */
export function collectorMilestonesAt(level: number): CollectorMilestone[] {
	return COLLECTOR_MILESTONES.filter((entry) => entry.level <= level);
}

/**
 * The standing from the Book's points and the milestones already kept. A
 * kept milestone stays, and its title with it, below its level.
 */
export function collectorStanding(
	steamId: string | null,
	breakdown: CollectorBreakdown,
	kept: Iterable<number>,
	/** Admin's level curve (collectorLevelWith); default collectorLevel. */
	levelOf: (points: number) => CollectorLevelState = collectorLevel
): CollectorStanding {
	const state = levelOf(collectorPoints(breakdown));
	const reached = new Set<number>(
		collectorMilestonesAt(state.level).map((entry) => entry.level)
	);
	for (const level of kept) {
		if (COLLECTOR_MILESTONES.some((entry) => entry.level === level)) {
			reached.add(level);
		}
	}
	const milestones = [...reached].sort((a, b) => a - b);
	const titles = COLLECTOR_MILESTONES.filter((entry) =>
		reached.has(entry.level)
	).map((entry) => entry.title);
	return {
		...state,
		breakdown,
		collectorsRed: reached.has(COLLECTOR_MILESTONES.at(-1)?.level ?? 50),
		milestones,
		steamId,
		title: titles.at(-1) ?? null,
		titles,
	};
}

/** What a game server is told about a milestone, so it can announce it. */
export interface CollectorStrike {
	level: number;
	/** "Title: Pack Rat". */
	reward: string;
	title: string;
}

export function collectorStrike(level: number): CollectorStrike | null {
	const entry = COLLECTOR_MILESTONES.find(
		(milestone) => milestone.level === level
	);
	return entry
		? { level: entry.level, reward: entry.reward, title: entry.title }
		: null;
}

export const EMPTY_COLLECTOR_BREAKDOWN: CollectorBreakdown = {
	bosses: 0,
	grades: 0,
	imprints: 0,
	medals: 0,
	robots: 0,
	spells: 0,
	stamps: 0,
	tokens: 0,
};
