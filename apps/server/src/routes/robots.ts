import {
	isRobotReportClass,
	ROBOT_ICON_MAX_LENGTH,
	ROBOT_ICON_PATTERN,
	ROBOT_ID_MAX_LENGTH,
	ROBOT_ID_PATTERN,
	ROBOT_NAME_MAX_LENGTH,
	ROBOT_REPORT_MAX_COUNT,
	ROBOT_REPORT_MAX_ROBOTS,
	type RobotReportClass,
	robotReportEntryProblem,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	requireSession,
	route,
} from "../http";
import {
	emptyRobotLog,
	readRobotCatalog,
	readRobotLog,
	recordRobotReport,
} from "../robot-log-store";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";
import { refuseWorkshopReport } from "../workshop-run-guard";

// The robot log: the game server reports which robots each merc met and
// helped destroy, and the site reads the log for the Collector's Book. The
// rules are in `@renown/game-data` (robot-log.ts). Halloween bosses go out in
// the same report and come back under `bosses` (halloween-bosses.ts).

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};

/** A report is accepted only when it was sent this close to the API's clock. */
const CLOCK_SKEW_MS = 300_000;

const UNAVAILABLE = "The robot log is not available right now";

const STEAM_ID = /^[0-9]{17}$/;
const steamIdSchema = z.string().regex(STEAM_ID);
/** No control characters, so a name cannot break a line or a terminal. */
const NO_CONTROL_CHARACTERS = /^\P{Cc}*$/u;

const robotSchema = z
	.object({
		boss: z.boolean(),
		// A robot's class, or "halloween" for a Halloween boss.
		class: z.custom<RobotReportClass>(isRobotReportClass),
		destroyed: z.number().int().min(0).max(ROBOT_REPORT_MAX_COUNT),
		giant: z.boolean(),
		icon: z.string().max(ROBOT_ICON_MAX_LENGTH).regex(ROBOT_ICON_PATTERN),
		id: z.string().max(ROBOT_ID_MAX_LENGTH).regex(ROBOT_ID_PATTERN),
		name: z
			.string()
			.min(1)
			.max(ROBOT_NAME_MAX_LENGTH)
			.regex(NO_CONTROL_CHARACTERS),
		seen: z.number().int().min(0).max(ROBOT_REPORT_MAX_COUNT),
	})
	.strict();

const reportSchema = z
	.object({
		batch: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		map: z.string().regex(/^[a-z0-9_]{1,64}$/),
		missionId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		robots: z.array(robotSchema).min(1).max(ROBOT_REPORT_MAX_ROBOTS),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: steamIdSchema,
		syncedAt: z.iso.datetime(),
	})
	.strict();

export function registerRobotRoutes(app: Hono<AppEnv>): void {
	// A game server reports the robots a merc met and destroyed since its
	// last report.
	app.post(
		"/api/renown/server-robots",
		route(
			Effect.fn("POST /api/renown/server-robots")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Robot log endpoint is not configured"
				);
				yield* requireJson(c, "Robot report must be JSON");
				const report = yield* decode(
					reportSchema,
					yield* jsonBody(c),
					400,
					"Invalid robot report"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				yield* refuseWorkshopReport(
					report.serverId,
					report.missionId,
					"Could not store the robot report"
				);
				const ids = new Set(report.robots.map((robot) => robot.id));
				if (ids.size !== report.robots.length) {
					return yield* refuse(400, "A robot is listed twice");
				}
				for (const robot of report.robots) {
					const problem = robotReportEntryProblem(robot);
					if (problem) {
						return yield* refuse(400, problem);
					}
				}
				const now = yield* Clock.currentTimeMillis;
				if (Math.abs(now - Date.parse(report.syncedAt)) > CLOCK_SKEW_MS) {
					return yield* refuse(
						409,
						"Robot report time is outside the accepted window"
					);
				}
				const answer = yield* database
					.run((db) => recordRobotReport(db, report, new Date(now)))
					.pipe(orUnavailable("Could not store the robot report"));
				return c.json(answer, answer.duplicate ? 200 : 202, NO_STORE);
			})
		)
	);

	// The signed-in merc's own log.
	app.get(
		"/api/renown/robots",
		route(
			Effect.fn("GET /api/renown/robots")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return c.json(emptyRobotLog(null), 200, PRIVATE);
				}
				const log = yield* database
					.run((db) => readRobotLog(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(log, 200, PRIVATE);
			})
		)
	);

	// Every robot any merc has met.
	app.get(
		"/api/renown/robots/catalog",
		route(
			Effect.fn("GET /api/renown/robots/catalog")(function* (c) {
				const database = yield* Database;
				const catalog = yield* database
					.run((db) => readRobotCatalog(db))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(catalog, 200, PUBLIC);
			})
		)
	);

	// Any merc's log. A merc who met no robot has an empty log.
	app.get(
		"/api/renown/robots/player/:steamId",
		route(
			Effect.fn("GET /api/renown/robots/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const log = yield* database
					.run((db) => readRobotLog(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(log, 200, PUBLIC);
			})
		)
	);
}
