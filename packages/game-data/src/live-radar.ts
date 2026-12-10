// The live radar: where each merc of a match stands, seen from above, for
// the radar on the live board. The game server samples its mercs about once
// a second and sends a report only when one of them moved, turned, died,
// came back or changed class, and only while somebody follows the match's
// topic `live:<serverId>` of the event stream. The API pushes each report
// there as a `live.radar` event, and keeps the last one for the board's
// first view (GET /api/renown/live, `match.radar`).
//
// The topic is public, so a report holds no names and no Steam IDs: only the
// game's user IDs, which the signed-in board matches to its squad.

import { TF_CLASS_IDS, type TfClassId } from "./live-match";

/** The event type on `live:<serverId>`. */
export const LIVE_RADAR_EVENT = "live.radar";

/** One merc on the radar, in Hammer units (x east, y north). */
export interface LiveRadarMerc {
	alive: boolean;
	classId: TfClassId | null;
	/** The game's user ID, as `LiveMatchPlayer.id`. */
	id: string;
	x: number;
	y: number;
	/** Where the merc looks: degrees counterclockwise from east. */
	yaw: number;
}

export interface LiveRadar {
	/** When the API took the report (ISO). */
	at: string;
	mapId: string;
	players: LiveRadarMerc[];
}

/** The event stream topic of a server's live match. */
export function liveRadarTopic(serverId: string): string {
	return `live:${serverId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseMerc(value: unknown): LiveRadarMerc | null {
	if (!isRecord(value)) {
		return null;
	}
	const x = finite(value.x);
	const y = finite(value.y);
	const id = typeof value.id === "string" && value.id ? value.id : null;
	if (x === null || y === null || id === null) {
		return null;
	}
	return {
		alive: value.alive !== false,
		classId: TF_CLASS_IDS.includes(value.classId as TfClassId)
			? (value.classId as TfClassId)
			: null,
		id,
		x,
		y,
		yaw: finite(value.yaw) ?? 0,
	};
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
	return {
		at,
		mapId,
		players: players.flatMap((player) => {
			const parsed = parseMerc(player);
			return parsed ? [parsed] : [];
		}),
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
