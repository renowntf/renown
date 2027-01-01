import {
	LIVE_RADAR_EVENT,
	type LiveRadar,
	type LiveRadarMerc,
	liveRadarTopic,
	type RadarSpot,
	WATCH_LIST_EVENT,
	WATCH_LIST_TOPIC,
	watchRadarTopic,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { eventBus, publishEvent } from "../events";
import {
	type AppEnv,
	decode,
	jsonBody,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import {
	type LiveMatchReport,
	type LiveRadarReport,
	liveRadarReportSchema,
} from "../schemas";
import {
	clearRadarObjectives,
	forgetRadarObjective,
	radarObjectiveFields,
} from "./live-radar-objective";

// The live radar (game-data live-radar.ts, live-watch.ts). A game server
// sends where its match stands only when something changed and only while
// somebody watches. Each report goes out at once on the match's topic
// `live:<serverId>`, which only the mercs in that match may follow
// (routes/live.ts registers the check), and, for a public server only, at
// once on the public topic `watch:<serverId>` in real time. Private servers
// never publish to `watch:<serverId>`.
//
// The last report is kept here, in memory, for the first view. Nothing is
// written to the database: a position is stale a second later, and an API
// restart only means the next report starts the radar again.

/** A kept report older than this is not shown: the server stopped sending. */
export const RADAR_KEEP_MS = 120_000;

/**
 * The API's own rate limit on one server's reports, as a token bucket: a
 * burst of RADAR_BURST, then RADAR_RATE a second. The plugin sends at most
 * 4 a second; a report past the limit is answered but neither kept nor
 * pushed.
 */
export const RADAR_BURST = 8;
export const RADAR_RATE = 5;

interface KeptRadar {
	at: number;
	/** The report as sent, to tell a change from a repeat. */
	key: string;
	radar: LiveRadar;
}

const kept = new Map<string, KeptRadar>();
const buckets = new Map<string, { at: number; tokens: number }>();
const hatches = new Map<string, { mapId: string; spot: RadarSpot }>();
const publicServers = new Map<string, boolean>();
const listKeys = new Map<string, string>();
/** Goes up with every change of the public list. */
let listChanges = 0;

/** Whether the server is public, as its last live report found it. */
export function radarPublic(serverId: string): boolean {
	return publicServers.get(serverId) === true;
}

/**
 * Notes whether a server is public (server-access-store.ts). A private one
 * never reaches the public topic or the public watch answer.
 */
export function setRadarPublic(serverId: string, isPublic: boolean): void {
	publicServers.set(serverId, isPublic);
}

/**
 * Whether anybody follows a server's match now: a merc in it on the live
 * topic, or, for a public server, anybody on the watch page.
 */
export function radarWatched(serverId: string): boolean {
	const bus = eventBus();
	const live = bus.listeners(liveRadarTopic(serverId));
	const watching = radarPublic(serverId)
		? bus.listeners(watchRadarTopic(serverId))
		: 0;
	return live + watching > 0;
}

/**
 * What a live match report is told: whether to send the radar. While somebody
 * watches, the server sends no radar only when nothing moved, so its last one
 * still holds and stays for the next viewer. An empty server has nobody to
 * show: told so, it sends its once-a-map parts (the hatch, the track) again
 * for the next match.
 */
export function keepRadar(report: LiveMatchReport, now: number): boolean {
	const watched =
		report.players.some((player) => !player.bot) &&
		radarWatched(report.serverId);
	const last = kept.get(report.serverId);
	if (watched && last && now - last.at <= RADAR_KEEP_MS) {
		last.at = now;
	}
	return watched;
}

/** The last radar of a server's match on a map, while it is current. */
export function radarOf(
	serverId: string,
	mapId: string,
	now: number
): LiveRadar | null {
	const last = kept.get(serverId);
	if (!last || now - last.at > RADAR_KEEP_MS || last.radar.mapId !== mapId) {
		return null;
	}
	return last.radar;
}

/**
 * The radar of a public server's match as the watch page shows it: the latest
 * frame in real time. Null for a private server or when stale.
 */
export function publicRadarOf(
	serverId: string,
	mapId: string,
	now: number
): LiveRadar | null {
	return radarPublic(serverId) ? radarOf(serverId, mapId, now) : null;
}

/** Drops a server's radar: its match is over. */
export function forgetRadar(serverId: string): void {
	kept.delete(serverId);
	hatches.delete(serverId);
	forgetRadarObjective(serverId);
	buckets.delete(serverId);
}

/** Drops every kept radar (tests). */
export function clearRadars(): void {
	kept.clear();
	hatches.clear();
	clearRadarObjectives();
	buckets.clear();
	publicServers.clear();
	listKeys.clear();
	listChanges += 1;
}

/** Takes one token of the server's bucket, or false past the limit. */
function withinRate(serverId: string, now: number): boolean {
	const bucket = buckets.get(serverId) ?? { at: now, tokens: RADAR_BURST };
	const tokens = Math.min(
		RADAR_BURST,
		bucket.tokens + ((now - bucket.at) / 1000) * RADAR_RATE
	);
	if (tokens < 1) {
		buckets.set(serverId, { at: now, tokens });
		return false;
	}
	buckets.set(serverId, { at: now, tokens: tokens - 1 });
	return true;
}

/** Health now and at full, when the report has both. */
function healthOf(entry: { health?: number; maxHealth?: number }) {
	return entry.health === undefined || entry.maxHealth === undefined
		? {}
		: { health: entry.health, maxHealth: entry.maxHealth };
}

/** The radar a report stands for, without its time. */
function radarFields(report: LiveRadarReport): Omit<LiveRadar, "at"> {
	if (report.hatch) {
		hatches.set(report.serverId, { mapId: report.map, spot: report.hatch });
	}
	const hatch = hatches.get(report.serverId);
	const players = report.players.map(
		(player): LiveRadarMerc => ({
			alive: player.alive,
			...(player.bot ? { bot: true } : {}),
			classId: player.classId ?? null,
			...healthOf(player),
			id: String(player.uid),
			...(player.team ? { team: player.team } : {}),
			x: player.x,
			y: player.y,
			yaw: player.yaw,
		})
	);
	return {
		...(report.bomb === undefined
			? {}
			: {
					bomb: report.bomb
						? {
								carrierId:
									report.bomb.carrier === undefined
										? null
										: String(report.bomb.carrier),
								x: report.bomb.x,
								y: report.bomb.y,
							}
						: null,
				}),
		...(hatch && hatch.mapId === report.map ? { hatch: hatch.spot } : {}),
		mapId: report.map,
		...radarObjectiveFields(report),
		players,
		...(report.robots
			? {
					robots: report.robots.map((robot) => ({
						classId: robot.classId ?? null,
						giant: robot.giant,
						...healthOf(robot),
						...(robot.icon ? { icon: robot.icon } : {}),
						id: String(robot.uid),
						x: robot.x,
						y: robot.y,
						yaw: robot.yaw,
					})),
				}
			: {}),
		...(report.tanks
			? {
					tanks: report.tanks.map((tank) => ({
						health: tank.health / 1000,
						id: String(tank.id),
						x: tank.x,
						y: tank.y,
					})),
				}
			: {}),
		...(report.wave && report.wave >= 1 ? { wave: report.wave } : {}),
	};
}

/** Keeps a report and pushes it when it differs from the last one. */
export function takeRadar(report: LiveRadarReport, now: number): boolean {
	for (const [serverId, last] of kept) {
		if (now - last.at > RADAR_KEEP_MS) {
			kept.delete(serverId);
		}
	}
	if (!withinRate(report.serverId, now)) {
		return false;
	}
	const fields = radarFields(report);
	const key = JSON.stringify(fields);
	const last = kept.get(report.serverId);
	if (last?.key === key) {
		last.at = now;
		return false;
	}
	const radar: LiveRadar = { at: new Date(now).toISOString(), ...fields };
	kept.set(report.serverId, { at: now, key, radar });
	publishEvent(liveRadarTopic(report.serverId), LIVE_RADAR_EVENT, radar);
	if (radarPublic(report.serverId)) {
		publishEvent(watchRadarTopic(report.serverId), LIVE_RADAR_EVENT, radar);
	}
	return true;
}

/**
 * How often the public list changed since the API started. What is kept for
 * that list (live-watch.ts) is good only while this stays the same.
 */
export function watchListChanges(): number {
	return listChanges;
}

/**
 * Says `watch.list` on the public topic `watch` when what the list shows of
 * a server changed (live-watch.ts). `summary` is null when its match ended.
 */
export function noteWatchList(serverId: string, summary: string | null): void {
	const last = listKeys.get(serverId) ?? null;
	if (last === summary) {
		return;
	}
	if (summary === null) {
		listKeys.delete(serverId);
	} else {
		listKeys.set(serverId, summary);
	}
	listChanges += 1;
	publishEvent(WATCH_LIST_TOPIC, WATCH_LIST_EVENT, { serverId });
}

export function registerLiveRadarRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/server-live/radar",
		route(
			Effect.fn("POST /api/renown/server-live/radar")(function* (c) {
				const gameServers = yield* requireGameServer(
					c,
					"Live radar endpoint is not configured"
				);
				yield* requireJson(c, "Live radar payload must be JSON");
				const report = yield* decode(
					liveRadarReportSchema,
					yield* jsonBody(c),
					400,
					"Invalid live radar payload"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				takeRadar(report, yield* Clock.currentTimeMillis);
				// The server stops sending once nobody watches.
				return c.json({ watched: radarWatched(report.serverId) }, 200);
			})
		)
	);
}
