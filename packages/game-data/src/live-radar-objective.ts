// The live radar's objective (live-radar.ts): what the robots or the mercs
// play for in the mode that runs, beyond Mann vs. Machine's bomb and hatch.
//
//   - Attack on Teufort turns a normal map into Mann vs. Machine. On a
//     Payload map the robots push the cart along its track past the
//     checkpoints; on a control point or King of the Hill map they take the
//     points; on a CTF map they carry RED's intel home like a bomb.
//   - Renown's own objectives on any map: the Escort's Civilian (or the
//     Expedition's Courier) and its drop point, the Raid's live capture
//     point and the Expedition's extraction Teleporter while it is open.
//
// The game server sends the cart and the goals with every report, the track
// and the points once per map and again when they change; the API keeps the
// last track and points of the map on every frame. A game server older than
// any of it sends none, and the board then draws none.

/** What the robots play for. Missing: Mann vs. Machine's bomb. */
export type RadarObjective = "bomb" | "intel" | "koth" | "payload" | "points";

export const RADAR_OBJECTIVES: readonly RadarObjective[] = [
	"bomb",
	"intel",
	"koth",
	"payload",
	"points",
];

/** Renown's own goals on the map. */
export const RADAR_GOAL_KINDS = [
	"civilian",
	"courier",
	"drop",
	"extract",
	"raid",
] as const;

export type RadarGoalKind = (typeof RADAR_GOAL_KINDS)[number];

/** A Raid point's letter, from A. */
export const RADAR_GOAL_LABEL = /^[A-H]$/;

/** The payload cart. */
export interface LiveRadarCart {
	/** How far along its track, from 0 to 1. */
	progress: number;
	/** Robots pushing it now; left out by a server that cannot tell. */
	pushers?: number;
	x: number;
	y: number;
}

/** A checkpoint (Payload), control point or hill, and who holds it. */
export interface LiveRadarPoint {
	/** The game's point index, from 0: the order on the HUD. */
	index: number;
	/** Null while nobody holds it. */
	owner: "blu" | "red" | null;
	x: number;
	y: number;
}

/** One of Renown's own goals. */
export interface LiveRadarGoal {
	/** The Civilian is down and waits for a merc to get it up. */
	down?: boolean;
	health?: number;
	kind: RadarGoalKind;
	/** A Raid point's letter. */
	label?: string;
	maxHealth?: number;
	/** The escort's walk or the Raid point's capture, from 0 to 1. */
	progress?: number;
	x: number;
	y: number;
}

/** The objective's part of a radar report. */
export interface RadarObjectiveFields {
	cart?: LiveRadarCart | null;
	goals?: LiveRadarGoal[];
	/** Missing on Mann vs. Machine and from an older game server. */
	objective?: RadarObjective;
	points?: LiveRadarPoint[];
	/** The cart's track, start to end, sent once per map and stage. */
	track?: { x: number; y: number }[];
}

/** The words the board uses for the objective's markers. */
export interface RadarObjectiveWords {
	/** What the robots carry: the bomb, or RED's intel. */
	carried: string;
	/** Where they carry it to. */
	drop: string;
	/** One of the map's points. */
	point: string;
}

const WORDS: Readonly<Record<RadarObjective, RadarObjectiveWords>> = {
	bomb: { carried: "Bomb", drop: "Hatch", point: "Control point" },
	intel: { carried: "Intel", drop: "Capture zone", point: "Control point" },
	koth: { carried: "Bomb", drop: "Capture zone", point: "Hill" },
	payload: { carried: "Bomb", drop: "Capture zone", point: "Checkpoint" },
	points: { carried: "Bomb", drop: "Capture zone", point: "Control point" },
};

/** The words for an objective; a report without one is Mann vs. Machine. */
export function radarObjectiveWords(
	objective: RadarObjective | undefined
): RadarObjectiveWords {
	return WORDS[objective ?? "bomb"];
}

/** Each goal's name on the board. */
export const RADAR_GOAL_NAMES: Readonly<Record<RadarGoalKind, string>> = {
	civilian: "Civilian",
	courier: "Courier",
	drop: "Drop point",
	extract: "Teleporter",
	raid: "Raid point",
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function share(value: unknown): number | null {
	const number = finite(value);
	return number === null ? null : Math.min(1, Math.max(0, number));
}

function spotOf(value: unknown): { x: number; y: number } | null {
	if (!isRecord(value)) {
		return null;
	}
	const x = finite(value.x);
	const y = finite(value.y);
	return x === null || y === null ? null : { x, y };
}

function parseCart(value: unknown): LiveRadarCart | null {
	const spot = spotOf(value);
	if (!(spot && isRecord(value))) {
		return null;
	}
	const pushers = finite(value.pushers);
	return {
		progress: share(value.progress) ?? 0,
		...(pushers !== null && pushers >= 0
			? { pushers: Math.round(pushers) }
			: {}),
		x: spot.x,
		y: spot.y,
	};
}

function parsePoint(value: unknown): LiveRadarPoint | null {
	const spot = spotOf(value);
	const index = isRecord(value) ? finite(value.index) : null;
	if (!(spot && isRecord(value)) || index === null || index < 0) {
		return null;
	}
	return {
		index: Math.floor(index),
		owner: value.owner === "red" || value.owner === "blu" ? value.owner : null,
		x: spot.x,
		y: spot.y,
	};
}

function parseGoal(value: unknown): LiveRadarGoal | null {
	const spot = spotOf(value);
	if (!(spot && isRecord(value))) {
		return null;
	}
	const kind = RADAR_GOAL_KINDS.find((known) => known === value.kind);
	if (!kind) {
		return null;
	}
	const progress = share(value.progress);
	const health = finite(value.health);
	const maxHealth = finite(value.maxHealth);
	const label =
		typeof value.label === "string" && RADAR_GOAL_LABEL.test(value.label)
			? value.label
			: null;
	return {
		...(value.down === true ? { down: true } : {}),
		...(health !== null && maxHealth !== null && health >= 0 && maxHealth >= 1
			? { health: Math.round(health), maxHealth: Math.round(maxHealth) }
			: {}),
		kind,
		...(label ? { label } : {}),
		...(progress === null ? {} : { progress }),
		x: spot.x,
		y: spot.y,
	};
}

function listOf<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
	return Array.isArray(value)
		? value.flatMap((item) => {
				const parsed = parse(item);
				return parsed ? [parsed] : [];
			})
		: [];
}

/** The objective's fields of a report; whatever is missing stays missing. */
export function parseRadarObjective(
	value: Record<string, unknown>
): RadarObjectiveFields {
	const objective = RADAR_OBJECTIVES.find((known) => known === value.objective);
	const track = listOf(value.track, spotOf);
	return {
		...("cart" in value ? { cart: parseCart(value.cart) } : {}),
		...("goals" in value ? { goals: listOf(value.goals, parseGoal) } : {}),
		...(objective ? { objective } : {}),
		...("points" in value ? { points: listOf(value.points, parsePoint) } : {}),
		// A track of one spot draws nothing.
		...(track.length >= 2 ? { track } : {}),
	};
}
