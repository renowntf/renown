// The mission debrief: what the end screen of a run reveals, in the manner
// of TF2's Mann vs. Machine loot screen. The squad's shared objectives, the
// completion bonus, and then each merc's loot, one merc at a time.
//
// The game server works the numbers out; the API stores them with the run and
// sends them as `debrief` next to `run` and `stats` on GET /api/renown/match.
// The site only shows them. Everything a player earns here is in-game: XP,
// tokens, spell tokens and Australium bars. None of it is ever sold.

import { shardsToBars } from "./cosmetics/bars";
import type { MvmMissionDifficulty } from "./mvm-missions";
import { type HeadBanked, parseHeadSack } from "./robot-heads";
import { parseTradeItemId } from "./trading/stacks";

export type DebriefDropKind = "token" | "spell" | "bars";

/** Why a merc got a drop: the run itself, the completion bonus, or a goal. */
export type DebriefDropSource = "run" | "completion" | "goal";

export interface DebriefDrop {
	count: number;
	/** The goal that paid this drop, when `source` is "goal". */
	goalId: string | null;
	/**
	 * A token's trade item id (`token:class:elite:medic`) or a spell id
	 * (`meteor_shower`). Null for bars.
	 */
	itemId: string | null;
	kind: DebriefDropKind;
	source: DebriefDropSource;
}

/** A goal the whole squad shares. Each one met is one more loot roll each. */
export interface DebriefGoal {
	/** One plain line on what it took: "The bomb never got past the gate." */
	detail: string;
	id: string;
	/** A short name: "Hold the line". */
	label: string;
	met: boolean;
	/** How close the squad got, when it is a number: "93% of credits". */
	score: string | null;
}

export interface DebriefXp {
	/** Credits picked up, which turn into XP one for one. */
	credits: number;
	/** The completion bonus, already doubled on a first clear. */
	completion: number;
	/** Contracts finished during the run. */
	contracts: number;
	/** An Expedition's banked haul. */
	haul: number;
	/** The fixed XP each star pays. */
	stars: number;
}

export interface DebriefMerc {
	avatarUrl: string | null;
	/** The class played at the end of the run. */
	classId: string | null;
	/**
	 * Proposed: damage dealt to robots in the run, for the squad lineup and
	 * its MVP. Missing from older servers.
	 */
	damage?: number;
	displayName: string;
	/** In the order they are revealed. */
	drops: readonly DebriefDrop[];
	/**
	 * Robot heads picked up in the run, as banked into the backpack
	 * (robot-heads.ts). Empty from servers older than heads.
	 */
	heads: readonly HeadBanked[];
	playerId: string;
	/** Proposed: robots destroyed in the run. Missing from older servers. */
	robots?: number;
	/** One line of praise, when the merc led the squad at something. */
	ribbon: string | null;
	xp: DebriefXp;
	/** The merc reading the report. */
	you: boolean;
}

export interface DebriefPassLevel {
	level: number;
	/** XP into this level. */
	xp: number;
	/** XP this level takes in all. */
	xpForLevel: number;
}

export interface RunDebrief {
	/** The completion bonus before a first clear doubles it. Null on a loss. */
	completion: {
		baseXp: number;
		multiplier: number;
	} | null;
	difficulty: MvmMissionDifficulty | null;
	firstClear: boolean;
	goals: readonly DebriefGoal[];
	/** The reader's season pass before and after the run. */
	pass: {
		after: DebriefPassLevel;
		before: DebriefPassLevel;
	} | null;
	squad: readonly DebriefMerc[];
}

const DIFFICULTIES: readonly MvmMissionDifficulty[] = [
	"normal",
	"intermediate",
	"advanced",
	"expert",
	"nightmare",
];
const DROP_KINDS: readonly DebriefDropKind[] = ["token", "spell", "bars"];
/**
 * A run saved before Renown had one currency (#178) may hold a "shards" drop.
 * It reads as the bars it would be worth now (SHARDS_PER_BAR).
 */
const OLD_SHARD_DROP = "shards";
const DROP_SOURCES: readonly DebriefDropSource[] = [
	"run",
	"completion",
	"goal",
];

/** At most this many mercs, drops a merc, and goals, so a bad answer stays small. */
export const DEBRIEF_LIMITS = { drops: 12, goals: 5, squad: 10 } as const;

type Loose = Record<string, unknown>;

function isRecord(value: unknown): value is Loose {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const trimmed = value.trim();
	return trimmed ? trimmed.slice(0, max) : null;
}

function count(value: unknown, max = 1_000_000): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(max, Math.max(0, Math.trunc(value)))
		: 0;
}

function pick<T extends string>(list: readonly T[], value: unknown): T | null {
	return typeof value === "string" &&
		(list as readonly string[]).includes(value)
		? (value as T)
		: null;
}

function parseDrop(
	value: unknown,
	goals: ReadonlySet<string>
): DebriefDrop | null {
	if (!isRecord(value)) {
		return null;
	}
	const oldShards = value.kind === OLD_SHARD_DROP;
	const kind = oldShards ? "bars" : pick(DROP_KINDS, value.kind);
	const source = pick(DROP_SOURCES, value.source) ?? "run";
	const amount = oldShards
		? shardsToBars(count(value.count, 9999))
		: count(value.count, 9999);
	if (!kind || amount === 0) {
		return null;
	}
	let itemId: string | null = null;
	if (kind === "token") {
		itemId = typeof value.itemId === "string" ? value.itemId : null;
		if (!(itemId && parseTradeItemId(itemId))) {
			return null;
		}
	}
	if (kind === "spell") {
		itemId = text(value.itemId, 40);
		if (!(itemId && /^[a-z_]+$/.test(itemId))) {
			return null;
		}
	}
	const goalId = source === "goal" ? text(value.goalId, 40) : null;
	return {
		count: amount,
		goalId: goalId && goals.has(goalId) ? goalId : null,
		itemId,
		kind,
		source,
	};
}

function parseGoal(value: unknown): DebriefGoal | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id, 40);
	const label = text(value.label, 40);
	if (!(id && label)) {
		return null;
	}
	return {
		detail: text(value.detail, 140) ?? "",
		id,
		label,
		met: value.met === true,
		score: text(value.score, 40),
	};
}

function parseXp(value: unknown): DebriefXp {
	const xp = isRecord(value) ? value : {};
	return {
		completion: count(xp.completion),
		contracts: count(xp.contracts),
		credits: count(xp.credits),
		haul: count(xp.haul),
		stars: count(xp.stars),
	};
}

function parseMerc(
	value: unknown,
	goals: ReadonlySet<string>
): DebriefMerc | null {
	if (!isRecord(value)) {
		return null;
	}
	const playerId = text(value.playerId, 64);
	if (!playerId) {
		return null;
	}
	const avatar = text(value.avatarUrl, 400);
	return {
		avatarUrl: avatar && /^https:\/\//.test(avatar) ? avatar : null,
		classId: text(value.classId, 20),
		displayName: text(value.displayName, 32) ?? "Merc",
		drops: (Array.isArray(value.drops) ? value.drops : [])
			.map((drop) => parseDrop(drop, goals))
			.filter((drop): drop is DebriefDrop => drop !== null)
			.slice(0, DEBRIEF_LIMITS.drops),
		heads: parseHeadSack(value.heads),
		playerId,
		ribbon: text(value.ribbon, 40),
		xp: parseXp(value.xp),
		you: value.you === true,
		// Only when the server sends them, so an older answer reads as before.
		...(typeof value.damage === "number"
			? { damage: count(value.damage, 1_000_000_000) }
			: {}),
		...(typeof value.robots === "number"
			? { robots: count(value.robots, 100_000) }
			: {}),
	};
}

function parsePassLevel(value: unknown): DebriefPassLevel | null {
	if (!isRecord(value)) {
		return null;
	}
	const level = count(value.level, 1000);
	const xpForLevel = count(value.xpForLevel);
	if (level === 0 || xpForLevel === 0) {
		return null;
	}
	return { level, xp: Math.min(count(value.xp), xpForLevel), xpForLevel };
}

/**
 * Reads the `debrief` of a match answer. Null when there is none, as from a
 * server older than the debrief, so the site can fall back to the plain report.
 */
export function parseRunDebrief(value: unknown): RunDebrief | null {
	if (!isRecord(value)) {
		return null;
	}
	const goals = (Array.isArray(value.goals) ? value.goals : [])
		.map(parseGoal)
		.filter((goal): goal is DebriefGoal => goal !== null)
		.slice(0, DEBRIEF_LIMITS.goals);
	const goalIds = new Set(goals.map((goal) => goal.id));
	const squad = (Array.isArray(value.squad) ? value.squad : [])
		.map((merc) => parseMerc(merc, goalIds))
		.filter((merc): merc is DebriefMerc => merc !== null)
		.slice(0, DEBRIEF_LIMITS.squad);
	if (squad.length === 0) {
		return null;
	}
	// Exactly one merc is the reader: the first one marked, else none.
	const reader = squad.findIndex((merc) => merc.you);
	const completion = isRecord(value.completion)
		? {
				baseXp: count(value.completion.baseXp),
				multiplier: Math.max(1, count(value.completion.multiplier, 10)),
			}
		: null;
	const before = isRecord(value.pass)
		? parsePassLevel(value.pass.before)
		: null;
	const after = isRecord(value.pass) ? parsePassLevel(value.pass.after) : null;
	return {
		completion: completion && completion.baseXp > 0 ? completion : null,
		difficulty: pick(DIFFICULTIES, value.difficulty),
		firstClear: value.firstClear === true,
		goals,
		pass: before && after ? { after, before } : null,
		squad: squad.map((merc, index) => ({ ...merc, you: index === reader })),
	};
}

/** All the XP a merc earned in the run. */
export function debriefXpTotal(merc: Pick<DebriefMerc, "xp">): number {
	const { completion, contracts, credits, haul, stars } = merc.xp;
	return completion + contracts + credits + haul + stars;
}

/** The completion bonus each merc gets, with a first clear's multiplier. */
export function debriefCompletionXp(
	debrief: Pick<RunDebrief, "completion">
): number {
	return debrief.completion
		? debrief.completion.baseXp * debrief.completion.multiplier
		: 0;
}

/** How many extra loot rolls the squad's met goals give each merc. */
export function debriefBonusRolls(debrief: Pick<RunDebrief, "goals">): number {
	return debrief.goals.filter((goal) => goal.met).length;
}

/**
 * The order of the reveal: the reader goes last, as the payoff, and the
 * others keep the order the server sent (the scoreboard).
 */
export function debriefRevealOrder(
	squad: readonly DebriefMerc[]
): readonly DebriefMerc[] {
	return [
		...squad.filter((merc) => !merc.you),
		...squad.filter((merc) => merc.you),
	];
}
