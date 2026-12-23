import {
	birthdayConfig,
	DEFAULT_SEASON,
	findMissionWaves,
	isTimerCategory,
	isTimerTrack,
	RUN_ID_PATTERN,
	TIMER_ALL_TIME,
	TIMER_MAX_LOST_TRIES,
	TIMER_MAX_RUN_MS,
	TIMER_MAX_SQUAD,
	TIMER_MAX_WAVES,
	type TimedRunSubmission,
	type TimerCategory,
	type TimerTrack,
	timedRunProblem,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";
import { readPublicBirthday } from "../birthday-store";
import { readUntimedMerc } from "../board-picks-store";
import {
	countryMercs,
	timerBoardWithCountries,
	timerRankingWithCountries,
} from "../country-boards-store";
import { readMercLinks } from "../github/account-links-store";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { orDefault } from "../lib/or-default";
import { readServiceStanding } from "../service-store";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { findSteamIdForUser, readRenownConfig } from "../store";
import { readTimerRanking } from "../timer-ranking";
import {
	readTimerBoard,
	readTimerFeed,
	readTimerIndex,
	readTimerPlayer,
} from "../timer-reads";
import { readTimerCompare, readTimerRunDetail } from "../timer-run-reads";
import { submitTimedRun } from "../timer-submit";
import { seasonInForce } from "../tunables-store";

// Timed missions: the game server reports a cleared run, and the site reads
// the records, boards and rankings. The rules are in `@renown/game-data`
// (timer.ts).

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
	Vary: "Cookie",
};

/** A run is accepted only when it finished this close to the API's clock. */
const CLOCK_SKEW_MS = 300_000;

const UNAVAILABLE = "Timed runs are not available right now";

const STEAM_ID = /^[0-9]{17}$/;
const steamIdSchema = z.string().regex(STEAM_ID);
const missionIdSchema = z.string().regex(/^[a-z0-9_-]{1,64}$/);
const trackSchema = z.custom<TimerTrack>(isTimerTrack);
const categorySchema = z.custom<TimerCategory>(isTimerCategory);
/** "all" or a season id. */
const periodSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
/** The public id of a run: the game server's id and its own run id. */
const runIdSchema = z.string().regex(RUN_ID_PATTERN);

const submissionSchema = z
	.object({
		durationMs: z.number().int().positive().max(TIMER_MAX_RUN_MS),
		finishedAt: z.iso.datetime(),
		// Optional, an older plugin sends neither: the lost tries, and the
		// fewest mercs on RED of a short-handed run (short-handed.ts).
		lostTries: z.number().int().min(0).max(TIMER_MAX_LOST_TRIES).optional(),
		lowestTeamSize: z.number().int().min(1).max(TIMER_MAX_SQUAD).optional(),
		mapId: z.string().regex(/^[a-z0-9_]{1,64}$/),
		missionId: missionIdSchema,
		runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		splitsMs: z
			.array(z.number().int().nonnegative().max(TIMER_MAX_RUN_MS))
			.min(1)
			.max(TIMER_MAX_WAVES),
		squad: z
			.array(
				z
					.object({
						className: z
							.string()
							.regex(/^[a-z_]{1,32}$/)
							.nullable(),
						displayName: z.string().max(64),
						fromStart: z.boolean(),
						steamId: steamIdSchema,
					})
					.strict()
			)
			.min(1)
			.max(TIMER_MAX_SQUAD),
		startWave: z.number().int().min(1).max(TIMER_MAX_WAVES),
		track: trackSchema,
	})
	.strict();

const pageSchema = (defaultLimit: number, maxLimit: number) => ({
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(maxLimit)
		.optional()
		.default(defaultLimit),
	offset: z.coerce.number().int().min(0).max(100_000).optional().default(0),
});

/** A country filter on a board or the ranking (country-boards-store.ts). */
const countrySchema = z
	.string()
	.regex(/^[A-Z]{2}$/)
	.optional();

const boardQuerySchema = z
	.object({
		category: categorySchema.optional().default("any"),
		country: countrySchema,
		missionId: missionIdSchema,
		period: periodSchema.optional().default(TIMER_ALL_TIME),
		track: trackSchema,
		...pageSchema(50, 100),
	})
	.strict();

const rankingQuerySchema = z
	.object({
		country: countrySchema,
		period: periodSchema.optional().default(TIMER_ALL_TIME),
		...pageSchema(50, 100),
	})
	.strict();

const recentQuerySchema = z
	.object({
		limit: z.coerce.number().int().min(1).max(50).optional().default(20),
	})
	.strict();

const compareQuerySchema = z
	.object({
		missionId: missionIdSchema,
		steamIds: z
			.string()
			.max(10 * 18)
			.optional()
			.transform((value) =>
				value ? [...new Set(value.split(",").map((id) => id.trim()))] : []
			)
			.pipe(z.array(steamIdSchema).max(10)),
		track: trackSchema,
	})
	.strict();

const runDetailQuerySchema = z
	.object({ category: categorySchema.optional().default("any") })
	.strict();

/** Query parameters present on the request, for a strict schema. */
function queryOf(c: AppContext, keys: readonly string[]) {
	const query: Record<string, string> = {};
	for (const key of keys) {
		const value = c.req.query(key);
		if (value !== undefined && value !== "") {
			query[key] = value;
		}
	}
	return query;
}

/** The season boards count for: the configured season, or the default. */
export const currentSeasonId = Effect.gen(function* () {
	const config = yield* readRenownConfig;
	const id = config.season ? seasonInForce(config).id : undefined;
	return typeof id === "string" && periodSchema.safeParse(id).success
		? id
		: DEFAULT_SEASON.id;
});

/**
 * The Steam ID of the signed-in merc, or undefined for a guest. A failed
 * session read is treated as a guest: public boards never fail on it.
 */
const viewerSteamId = Effect.fnUntraced(function* (c: AppContext) {
	const auth = yield* Auth;
	const session = yield* auth
		.session(c.req.raw.headers)
		.pipe(Effect.catchDefect(() => Effect.succeed(null)));
	if (!session) {
		return { signedIn: false, steamId: undefined };
	}
	const steamId = yield* findSteamIdForUser(session.user.id);
	return {
		signedIn: true,
		steamId: steamId && STEAM_ID.test(steamId) ? steamId : undefined,
	};
});

/** The number of waves a timed route has, when the catalog knows it. */
function routeWaves(run: TimedRunSubmission): number | undefined {
	const waves = findMissionWaves(run.missionId);
	if (waves === undefined) {
		return;
	}
	return run.track === "blitz" ? waves - run.startWave + 1 : waves;
}

export function registerTimerRoutes(app: Hono<AppEnv>): void {
	// A game server reports a run that ended with the last wave cleared.
	app.post(
		"/api/renown/timer/runs",
		route(
			Effect.fn("POST /api/renown/timer/runs")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Timer endpoint is not configured"
				);
				yield* requireJson(c, "Timed run must be JSON");
				const run = yield* decode(
					submissionSchema,
					yield* jsonBody(c),
					400,
					"Invalid timed run"
				);
				if (!gameServers.isKnown(run.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				if (run.track !== "blitz" && run.startWave !== 1) {
					return yield* refuse(400, "Only Blitz starts after wave 1");
				}
				const waves = routeWaves(run);
				if (waves !== undefined && waves < 1) {
					return yield* refuse(400, "The start wave is past the last wave");
				}
				const problem = timedRunProblem(run, waves);
				if (problem) {
					return yield* refuse(400, problem);
				}
				const now = yield* Clock.currentTimeMillis;
				if (Math.abs(now - Date.parse(run.finishedAt)) > CLOCK_SKEW_MS) {
					return yield* refuse(
						409,
						"Run finish time is outside the accepted window"
					);
				}
				const seasonId = yield* currentSeasonId;
				const result = yield* database
					.run((db) => submitTimedRun(db, run, seasonId, new Date(now)))
					.pipe(orUnavailable("Could not store the timed run"));
				return c.json(result.answer, result.repeat ? 202 : 201, NO_STORE);
			})
		)
	);

	// What the game server shows as live splits: the records and each
	// merc's best on the board. Public data, so no token is needed.
	app.get(
		"/api/renown/timer/compare",
		route(
			Effect.fn("GET /api/renown/timer/compare")(function* (c) {
				const database = yield* Database;
				const query = yield* decode(
					compareQuerySchema,
					queryOf(c, ["missionId", "steamIds", "track"]),
					400,
					"Invalid timer comparison"
				);
				const seasonId = yield* currentSeasonId;
				const answer = yield* database
					.run((db) =>
						readTimerCompare(
							db,
							query.missionId,
							query.track,
							query.steamIds,
							seasonId
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, {
					"Cache-Control": "public, max-age=5",
				});
			})
		)
	);

	// Every timed board with its records, for the records page.
	app.get(
		"/api/renown/timer",
		route(
			Effect.fn("GET /api/renown/timer")(function* (c) {
				const database = yield* Database;
				const viewer = yield* viewerSteamId(c);
				const config = yield* readRenownConfig;
				const seasonId = yield* currentSeasonId;
				const answer = yield* database
					.run((db) => readTimerIndex(db, config, seasonId, viewer.steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, viewer.signedIn ? PRIVATE : PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/timer/board",
		route(
			Effect.fn("GET /api/renown/timer/board")(function* (c) {
				const database = yield* Database;
				const query = yield* decode(
					boardQuerySchema,
					queryOf(c, [
						"category",
						"country",
						"limit",
						"missionId",
						"offset",
						"period",
						"track",
					]),
					400,
					"Invalid timer board"
				);
				const viewer = yield* viewerSteamId(c);
				const only = yield* countryMercs(query.country);
				const answer = yield* database
					.run((db) =>
						readTimerBoard(
							db,
							{
								category: query.category,
								missionId: query.missionId,
								period: query.period,
								track: query.track,
							},
							{ limit: query.limit, offset: query.offset },
							viewer.steamId,
							only
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					yield* timerBoardWithCountries(answer),
					200,
					viewer.signedIn ? PRIVATE : PUBLIC
				);
			})
		)
	);

	app.get(
		"/api/renown/timer/recent",
		route(
			Effect.fn("GET /api/renown/timer/recent")(function* (c) {
				const database = yield* Database;
				const query = yield* decode(
					recentQuerySchema,
					queryOf(c, ["limit"]),
					400,
					"Invalid timer feed"
				);
				const entries = yield* database
					.run((db) => readTimerFeed(db, query.limit))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ entries }, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/timer/ranking",
		route(
			Effect.fn("GET /api/renown/timer/ranking")(function* (c) {
				const database = yield* Database;
				const query = yield* decode(
					rankingQuerySchema,
					queryOf(c, ["country", "limit", "offset", "period"]),
					400,
					"Invalid timer ranking"
				);
				const viewer = yield* viewerSteamId(c);
				const only = yield* countryMercs(query.country);
				const answer = yield* database
					.run((db) =>
						readTimerRanking(
							db,
							query.period,
							{ limit: query.limit, offset: query.offset },
							viewer.steamId,
							only
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					yield* timerRankingWithCountries(answer),
					200,
					viewer.signedIn ? PRIVATE : PUBLIC
				);
			})
		)
	);

	app.get(
		"/api/renown/timer/players/:steamId",
		route(
			Effect.fn("GET /api/renown/timer/players/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const seasonId = yield* currentSeasonId;
				const timed = yield* database
					.run((db) => readTimerPlayer(db, steamId, seasonId))
					.pipe(orUnavailable(UNAVAILABLE));
				// A merc with a Renown account and no timed run has a page too:
				// the same answer with no personal best and no ranking.
				const player = timed ?? (yield* readUntimedMerc(steamId));
				if (!player) {
					return yield* refuse(404, "No such merc on Renown", PUBLIC);
				}
				// The merc's first day (Years of Service), their birthday as far
				// as they show it, and their linked GitHub (never their Discord
				// name). None of them may cost the answer.
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const extra = yield* database
					.run(async (db) => {
						const [birthday, service, links] = await Promise.all([
							birthdayConfig(config).enabled
								? readPublicBirthday(db, steamId, now)
								: { birthday: null, birthdayToday: false },
							readServiceStanding(db, { steamId }, now),
							readMercLinks(db, steamId).then(({ github }) => ({ github })),
						]);
						return { ...birthday, links, serviceSince: service.since };
					})
					.pipe(
						orDefault(() => ({
							birthday: null,
							birthdayToday: false,
							links: { github: null },
							serviceSince: null,
						}))
					);
				return c.json({ ...player, ...extra }, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/timer/runs/:runId",
		route(
			Effect.fn("GET /api/renown/timer/runs/:runId")(function* (c) {
				const database = yield* Database;
				const runId = runIdSchema.safeParse(c.req.param("runId"));
				if (!runId.success) {
					return yield* refuse(404, "Timed run not found");
				}
				const query = yield* decode(
					runDetailQuerySchema,
					queryOf(c, ["category"]),
					400,
					"Invalid timed run query"
				);
				const detail = yield* database
					.run((db) => readTimerRunDetail(db, runId.data, query.category))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!detail) {
					return yield* refuse(404, "Timed run not found");
				}
				return c.json(detail, 200, PUBLIC);
			})
		)
	);
}
