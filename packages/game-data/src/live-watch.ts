// The public watch page (/live and /live/<serverId>): every running match on
// a public server can be followed by anyone, from above, in real time.
//
//   GET /api/renown/watch             { matches, recent }: the running public
//                                     matches, and the last finished ones
//                                     for when none runs
//   GET /api/renown/watch/:serverId   { match }: one public match as the
//                                     live board draws it, without anything
//                                     that is one player's own (contracts,
//                                     XP, haul, the join address), with the
//                                     real-time radar
//
// The radar of a public match goes out at once on the public topic
// `watch:<serverId>` as the game sends it. Private servers never publish to
// `watch:<serverId>`; the live topic `live:<serverId>` is for the mercs in
// that match only. The public topic `watch` (no parameter) says `watch.list`
// whenever the list changed: a match started or ended, its wave, phase or
// head count moved.

import { type AotSide, isAotSide } from "./aot-routes";
import type { LiveMatch } from "./live-match";

export const WATCH_LIST_PATH = "/api/renown/watch";

/** The public topic of the running public matches. */
export const WATCH_LIST_TOPIC = "watch";

/** Said on `watch` when the list changed; its data is not needed. */
export const WATCH_LIST_EVENT = "watch.list";

/** The public real-time radar topic of one server's match. */
export function watchRadarTopic(serverId: string): string {
	return `watch:${serverId}`;
}

/** The page of one public match. */
export function watchMatchPath(serverId: string): string {
	return `/live/${encodeURIComponent(serverId)}`;
}

/** The API path of one public match. */
export function watchMatchApiPath(serverId: string): string {
	return `${WATCH_LIST_PATH}/${encodeURIComponent(serverId)}`;
}

/** One running match on a public server, for the list. */
export interface WatchListMatch {
	/** The side of the AOT mission as the game server reported it; null or
	 * missing on an MvM map or from an older server (aot-mission-side.ts). */
	aotSide?: AotSide | null;
	difficulty: string | null;
	mapId: string;
	maxPlayers: number;
	missionTitle: string;
	mode: LiveMatch["mode"];
	phase: LiveMatch["phase"];
	/** Seconds a wave was running (liveMatchSeconds); null from an older
	 * server. */
	playedSeconds?: number | null;
	/** Mercs on the server now, bots left out. */
	players: number;
	playlistId: LiveMatch["playlistId"];
	serverId: string;
	serverLabel: string;
	startedAt: string;
	/** When the server last reported (ISO). */
	updatedAt?: string | null;
	wave: number;
	waves: number | null;
}

/** A finished match, for the page when nothing runs. */
export interface WatchRecentMatch {
	/** The side of the AOT mission as the game server reported it; null or
	 * missing on an MvM map or from an older server (aot-mission-side.ts). */
	aotSide?: AotSide | null;
	completed: boolean;
	/** When the last merc of it was synced (ISO). */
	endedAt: string;
	id: string;
	mapId: string;
	missionTitle: string;
	mode: LiveMatch["mode"];
	/** Mercs who played it. */
	players: number;
	/** The run report page, or null while that page is not open. */
	runPath: string | null;
	wave: number;
}

export interface WatchListAnswer {
	matches: WatchListMatch[];
	recent: WatchRecentMatch[];
	/** The API's clock when it answered (ISO). Missing from an older API. */
	serverTime?: string;
	/** The API's clock minus the device's when the page read the answer. Set
	 * by the page. Read it through liveMatchNow. */
	skewMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
	return typeof value === "string" && value ? value : null;
}

function int(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: null;
}

const MODES: readonly LiveMatch["mode"][] = ["rift", "expedition", "aot"];
const PHASES: readonly LiveMatch["phase"][] = ["setup", "wave", "won", "lost"];

function modeOf(value: unknown): LiveMatch["mode"] {
	return MODES.includes(value as LiveMatch["mode"])
		? (value as LiveMatch["mode"])
		: "rift";
}

function parseListMatch(value: unknown): WatchListMatch | null {
	if (!isRecord(value)) {
		return null;
	}
	const serverId = text(value.serverId);
	const mapId = text(value.mapId);
	const startedAt = text(value.startedAt);
	if (!(serverId && mapId && startedAt)) {
		return null;
	}
	return {
		...(isAotSide(value.aotSide) ? { aotSide: value.aotSide } : {}),
		difficulty: text(value.difficulty),
		mapId,
		maxPlayers: int(value.maxPlayers) ?? 0,
		missionTitle: text(value.missionTitle) ?? "",
		mode: modeOf(value.mode),
		phase: PHASES.includes(value.phase as LiveMatch["phase"])
			? (value.phase as LiveMatch["phase"])
			: "wave",
		playedSeconds: int(value.playedSeconds),
		players: int(value.players) ?? 0,
		playlistId: (text(value.playlistId) as LiveMatch["playlistId"]) ?? null,
		serverId,
		serverLabel: text(value.serverLabel) ?? serverId,
		startedAt,
		updatedAt: text(value.updatedAt),
		wave: Math.max(1, int(value.wave) ?? 1),
		waves: int(value.waves) || null,
	};
}

function parseRecent(value: unknown): WatchRecentMatch | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const mapId = text(value.mapId);
	const endedAt = text(value.endedAt);
	if (!(id && mapId && endedAt)) {
		return null;
	}
	const runPath = text(value.runPath);
	return {
		...(isAotSide(value.aotSide) ? { aotSide: value.aotSide } : {}),
		completed: value.completed === true,
		endedAt,
		id,
		mapId,
		missionTitle: text(value.missionTitle) ?? "",
		mode: modeOf(value.mode),
		players: int(value.players) ?? 0,
		// Only a path on this site.
		runPath:
			runPath?.startsWith("/") && !runPath.startsWith("//") ? runPath : null,
		wave: int(value.wave) ?? 0,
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

/** The list answer, or null when it is not one. `deviceNow` is the device's
 * clock when the answer came. */
export function parseWatchList(
	value: unknown,
	deviceNow = Date.now()
): WatchListAnswer | null {
	if (!isRecord(value)) {
		return null;
	}
	const serverNow = Date.parse(text(value.serverTime) ?? "");
	return {
		matches: listOf(value.matches, parseListMatch),
		recent: listOf(value.recent, parseRecent),
		...(Number.isNaN(serverNow) ? {} : { skewMs: serverNow - deviceNow }),
	};
}
