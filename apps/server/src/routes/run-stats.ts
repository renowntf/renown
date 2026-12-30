import {
	type CompetitiveStats,
	COMPETITIVE_SCOPES,
	type MapTotalsBoard,
	type MapTotalsSheet,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Document } from "mongodb";
import { z } from "zod";

import { type AppEnv, decode, orUnavailable, refuse, route } from "../http";
import {
	competitivePipeline,
	mapTotalsPipeline,
	RUN_SESSIONS,
	shapeCompetitive,
	shapeMapTotalsBoard,
	shapeMapTotalsSheet,
	stillPlayed,
	TtlCache,
} from "../run-stats";
import { Database } from "../services/database";
import { LIVE_KEEP_MS, type StoredLiveMatch } from "./live";

// Public run stats (game-data run-stats.ts): win ratios and clear times by
// mission, map or merc, and the totals of every map. The aggregations and
// their shaping are in ../run-stats.ts. Every answer is the same for every
// visitor, so it is kept in memory for a minute and shared caches may hold it.

const TTL_MS = 60_000;
const PUBLIC = {
	"Cache-Control": "public, max-age=60, stale-while-revalidate=120",
} as const;

const MAP_ID = /^[a-z0-9_]{1,64}$/;
const MISSION_ID = /^[a-z0-9_-]{1,64}$/;
const STEAM_ID = /^[0-9]{17}$/;

const competitiveQuerySchema = z
	.object({
		id: z.string().min(1).max(64).optional(),
		scope: z.enum(COMPETITIVE_SCOPES),
	})
	.strict()
	.refine((query) => {
		if (query.scope === "player") {
			return query.id !== undefined && STEAM_ID.test(query.id);
		}
		if (query.id === undefined) {
			return true;
		}
		return (query.scope === "map" ? MAP_ID : MISSION_ID).test(query.id);
	});

const competitiveCache = new TtlCache<CompetitiveStats>(TTL_MS, 500);
const boardCache = new TtlCache<MapTotalsBoard>(TTL_MS, 1);
const sheetCache = new TtlCache<MapTotalsSheet>(TTL_MS, 200);

/** Runs a pipeline that leaves out the runs played on a server at `now`. */
function aggregate(
	now: number,
	pipelineFor: (playing: ReturnType<typeof stillPlayed>) => Document[]
) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const running = yield* database.run((db) =>
			db
				.collection<StoredLiveMatch>("renown_live_matches")
				.find(
					{ syncedAt: { $gte: new Date(now - LIVE_KEEP_MS) } },
					{ projection: { mode: 1, runId: 1, startedAt: 1 } }
				)
				.toArray()
		);
		const pipeline = pipelineFor(
			stillPlayed(running.map((match) => ({ ...match, serverId: match._id })))
		);
		const [facet] = yield* database.run((db) =>
			db
				.collection(RUN_SESSIONS)
				.aggregate(pipeline, { allowDiskUse: true })
				.toArray()
		);
		return facet as Record<string, unknown> | undefined;
	});
}

export function registerRunStatsRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/stats/competitive",
		route(
			Effect.fn("GET /api/renown/stats/competitive")(function* (c) {
				const query = yield* decode(
					competitiveQuerySchema,
					{
						...(c.req.query("id") ? { id: c.req.query("id") } : {}),
						scope: c.req.query("scope") ?? "map",
					},
					400,
					"Invalid stats query"
				);
				const id = query.id ?? null;
				const key = `${query.scope}:${id ?? "*"}`;
				const now = yield* Clock.currentTimeMillis;
				const kept = competitiveCache.get(key, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const facet = yield* aggregate(now, (playing) =>
					competitivePipeline(query.scope, id, playing)
				).pipe(orUnavailable("Could not read the run stats"));
				const answer = shapeCompetitive(facet, query.scope, id, new Date(now));
				competitiveCache.set(key, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/stats/maps",
		route(
			Effect.fn("GET /api/renown/stats/maps")(function* (c) {
				const now = yield* Clock.currentTimeMillis;
				const kept = boardCache.get("all", now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const facet = yield* aggregate(now, (playing) =>
					mapTotalsPipeline(null, playing)
				).pipe(orUnavailable("Could not read the map stats"));
				const answer = shapeMapTotalsBoard(facet, new Date(now));
				boardCache.set("all", answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/stats/maps/:map",
		route(
			Effect.fn("GET /api/renown/stats/maps/:map")(function* (c) {
				const map = c.req.param("map") ?? "";
				if (!MAP_ID.test(map)) {
					return yield* refuse(400, "Invalid map");
				}
				const now = yield* Clock.currentTimeMillis;
				const kept = sheetCache.get(map, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const facet = yield* aggregate(now, (playing) =>
					mapTotalsPipeline(map, playing)
				).pipe(orUnavailable("Could not read the map stats"));
				const answer = shapeMapTotalsSheet(facet, map, new Date(now));
				sheetCache.set(map, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}

/** Indexes for the stats reads by map and mission, created at start. */
export const ensureRunStatsIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			database.run((db) =>
				db.collection(RUN_SESSIONS).createIndex({ map: 1, syncedAt: -1 })
			),
			database.run((db) =>
				db.collection(RUN_SESSIONS).createIndex({ missionId: 1, syncedAt: -1 })
			),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} run stats indexes`
		);
	}
});
