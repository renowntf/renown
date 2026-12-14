// The live radar: where each merc of a match stands, seen from above, for
// the radar on the live board and the public watch page (live-watch.ts).
// The game server samples its match a few times a second and sends a report
// only when something moved, turned, died, came back or changed class, and
// only while somebody follows the match on the website. The API pushes each
// report at once on the match's topic `live:<serverId>`, which only the
// mercs in that match may follow, and 15 seconds later on the public topic
// `watch:<serverId>` (live-watch.ts), so a viewer never sees the match ahead
// of the game.
//
// A report holds no names and no Steam IDs: only the game's user IDs, which
// a board matches to its squad.

import { TF_CLASS_IDS, type TfClassId } from "./live-match";
import {
	parseRadarObjective,
	type RadarObjectiveFields,
} from "./live-radar-objective";

/** The event type on `live:<serverId>` and `watch:<serverId>`. */
export const LIVE_RADAR_EVENT = "live.radar";

/** The two playing teams, as TF2 numbers them (2 RED, 3 BLU). */
export type RadarTeam = "red" | "blu";

/**
 * Health points now and at full, as the game counts them. Overheal puts
 * `health` above `maxHealth`. A game server older than health on the radar
 * sends neither, and the board then shows no health at all.
 */
export interface RadarHealth {
	health?: number;
	maxHealth?: number;
}

/** One merc on the radar, in Hammer units (x east, y north). */
export interface LiveRadarMerc extends RadarHealth {
	alive: boolean;
	/** A bot on the mercs' side (Defender Bots, a filled seat). */
	bot?: boolean;
	classId: TfClassId | null;
	/** The game's user ID, as `LiveMatchPlayer.id`. */
	id: string;
	/** Left out by a game server older than teams on the radar. */
	team?: RadarTeam | null;
	x: number;
	y: number;
	/** Where the merc looks: degrees counterclockwise from east. */
	yaw: number;
}

/** One robot of the Mann vs. Machine horde, alive now. */
export interface LiveRadarRobot extends RadarHealth {
	classId: TfClassId | null;
	/** A giant robot: drawn bigger. */
	giant: boolean;
	/** The icon TF2 draws for it on the wave bar, such as "heavy_gru" (the
	 * popfile's ClassIcon). A game server older than icons on the radar sends
	 * none. */
	icon?: string;
	/** The game's user ID of the bot, for this match only. */
	id: string;
	x: number;
	y: number;
	yaw: number;
}

/** A Tank on its way to the hatch. */
export interface LiveRadarTank {
	/** Health left, from 0 to 1. */
	health: number;
	id: string;
	x: number;
	y: number;
}

/** The bomb: where it lies, or who carries it. */
export interface LiveRadarBomb {
	/** The user ID of the robot (or merc) that carries it; null on the ground. */
	carrierId: string | null;
	x: number;
	y: number;
}

/** A fixed spot on the map, such as the bomb hatch. */
export interface RadarSpot {
	x: number;
	y: number;
}

/** The objective's fields (cart, track, points, goals): live-radar-objective.ts. */
export interface LiveRadar extends RadarObjectiveFields {
	/** When the API took the report (ISO). */
	at: string;
	/** Null or missing when the map has no bomb or it is not out. */
	bomb?: LiveRadarBomb | null;
	/** The bomb hatch, sent once per map. */
	hatch?: RadarSpot | null;
	mapId: string;
	players: LiveRadarMerc[];
	/** Left out by a game server older than robots on the radar. */
	robots?: LiveRadarRobot[];
	tanks?: LiveRadarTank[];
	/** The wave (or round) the report is from, counted from 1. */
	wave?: number | null;
}

/** The event stream topic of a server's live match (its mercs only). */
export function liveRadarTopic(serverId: string): string {
	return `live:${serverId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function classOf(value: unknown): TfClassId | null {
	return TF_CLASS_IDS.includes(value as TfClassId)
		? (value as TfClassId)
		: null;
}

function idOf(value: unknown): string | null {
	return typeof value === "string" && value ? value : null;
}

function spotOf(value: unknown): RadarSpot | null {
	if (!isRecord(value)) {
		return null;
	}
	const x = finite(value.x);
	const y = finite(value.y);
	return x === null || y === null ? null : { x, y };
}

/** Both numbers or neither: half a health bar says nothing. */
function healthOf(value: Record<string, unknown>): RadarHealth {
	const health = finite(value.health);
	const maxHealth = finite(value.maxHealth);
	return health === null || maxHealth === null || health < 0 || maxHealth < 1
		? {}
		: { health: Math.round(health), maxHealth: Math.round(maxHealth) };
}

function parseMerc(value: unknown): LiveRadarMerc | null {
	const spot = spotOf(value);
	if (!(spot && isRecord(value))) {
		return null;
	}
	const id = idOf(value.id);
	if (id === null) {
		return null;
	}
	return {
		alive: value.alive !== false,
		...(value.bot === true ? { bot: true } : {}),
		classId: classOf(value.classId),
		...healthOf(value),
		id,
		...(value.team === "red" || value.team === "blu"
			? { team: value.team }
			: {}),
		x: spot.x,
		y: spot.y,
		yaw: finite(value.yaw) ?? 0,
	};
}

/** An icon is a file name, as the game server cleans it. */
export const RADAR_ICON_NAME = /^[a-z0-9_]{1,47}$/;

function parseRobot(value: unknown): LiveRadarRobot | null {
	const spot = spotOf(value);
	if (!(spot && isRecord(value))) {
		return null;
	}
	const id = idOf(value.id);
	const icon =
		typeof value.icon === "string" && RADAR_ICON_NAME.test(value.icon)
			? value.icon
			: null;
	return id === null
		? null
		: {
				classId: classOf(value.classId),
				giant: value.giant === true,
				...healthOf(value),
				...(icon ? { icon } : {}),
				id,
				x: spot.x,
				y: spot.y,
				yaw: finite(value.yaw) ?? 0,
			};
}

function parseTank(value: unknown): LiveRadarTank | null {
	const spot = spotOf(value);
	if (!(spot && isRecord(value))) {
		return null;
	}
	const id = idOf(value.id);
	const health = finite(value.health);
	return id === null || health === null
		? null
		: { health: Math.min(1, Math.max(0, health)), id, x: spot.x, y: spot.y };
}

function parseBomb(value: unknown): LiveRadarBomb | null {
	const spot = spotOf(value);
	if (!(spot && isRecord(value))) {
		return null;
	}
	return { carrierId: idOf(value.carrierId), x: spot.x, y: spot.y };
}

function listOf<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
	return Array.isArray(value)
		? value.flatMap((item) => {
				const parsed = parse(item);
				return parsed ? [parsed] : [];
			})
		: [];
}

/** A radar report as the API sends it, or null when it is not one. */
export function parseLiveRadar(value: unknown): LiveRadar | null {
	if (!isRecord(value)) {
		return null;
	}
	const { at, mapId, players } = value;
	if (
		typeof at !== "string" ||
		Number.isNaN(Date.parse(at)) ||
		typeof mapId !== "string" ||
		!mapId ||
		!Array.isArray(players)
	) {
		return null;
	}
	const wave = finite(value.wave);
	return {
		at,
		...("bomb" in value ? { bomb: parseBomb(value.bomb) } : {}),
		...("hatch" in value ? { hatch: spotOf(value.hatch) } : {}),
		mapId,
		...parseRadarObjective(value),
		players: listOf(players, parseMerc),
		...("robots" in value ? { robots: listOf(value.robots, parseRobot) } : {}),
		...("tanks" in value ? { tanks: listOf(value.tanks, parseTank) } : {}),
		...(wave !== null && wave >= 1 ? { wave: Math.floor(wave) } : {}),
	};
}

/** The newer of two reports; a report never replaces a newer one. */
export function newerRadar(
	shown: LiveRadar | null,
	next: LiveRadar | null
): LiveRadar | null {
	if (!(shown && next)) {
		return next ?? shown;
	}
	return Date.parse(next.at) >= Date.parse(shown.at) ? next : shown;
}
