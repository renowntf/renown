import {
	LIVE_RADAR_EVENT,
	type LiveRadar,
	liveRadarTopic,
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
import { type LiveRadarReport, liveRadarReportSchema } from "../schemas";

// The live radar (game-data live-radar.ts). A game server sends where its
// mercs stand only when something changed and only while somebody watches;
// each report goes out at once on the match's topic `live:<serverId>` and
// the last one is kept here, in memory, for the board's first view. Nothing
// is written to the database: a position is stale a second later, and an
// API restart only means the next report starts the radar again.

/** A kept report older than this is not shown: the server stopped sending. */
export const RADAR_KEEP_MS = 120_000;

interface KeptRadar {
	at: number;
	/** The players as sent, to tell a change from a repeat. */
	key: string;
	radar: LiveRadar;
}

const kept = new Map<string, KeptRadar>();

/** Whether anybody follows a server's live topic now. */
export function radarWatched(serverId: string): boolean {
	return eventBus().listeners(liveRadarTopic(serverId)) > 0;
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

/** Drops a server's radar: its match is over. */
export function forgetRadar(serverId: string): void {
	kept.delete(serverId);
}

/** Drops every kept radar (tests). */
export function clearRadars(): void {
	kept.clear();
}

/** Keeps a report and pushes it when it differs from the last one. */
export function takeRadar(report: LiveRadarReport, now: number): boolean {
	for (const [serverId, last] of kept) {
		if (now - last.at > RADAR_KEEP_MS) {
			kept.delete(serverId);
		}
	}
	const players = report.players.map((player) => ({
		alive: player.alive,
		classId: player.classId ?? null,
		id: String(player.uid),
		x: player.x,
		y: player.y,
		yaw: player.yaw,
	}));
	const key = `${report.map}|${JSON.stringify(players)}`;
	const last = kept.get(report.serverId);
	if (last?.key === key) {
		last.at = now;
		return false;
	}
	const radar: LiveRadar = {
		at: new Date(now).toISOString(),
		mapId: report.map,
		players,
	};
	kept.set(report.serverId, { at: now, key, radar });
	publishEvent(liveRadarTopic(report.serverId), LIVE_RADAR_EVENT, radar);
	return true;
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
