import {
	type CatalogStatKey,
	type ClassStatSheet,
	type ClassStatTotals,
	type CommunityStatsAnswer,
	classStatStandings,
	isCatalogStatKey,
	isCountryCode,
	PLAYER_REGION_IDS,
	type StatBoardAnswer,
	STAT_SCOPES,
	type StatScope,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { readCareerCanteens } from "../canteen-stats-store";
import { type AppEnv, decode, orUnavailable, refuse, route } from "../http";
import { softly } from "../lib/or-default";
import { boardMercs, boardView } from "../region-store";
import { TtlCache } from "../run-stats";
import { Database } from "../services/database";
import {
	readClassStatTotals,
	readCommunityStats,
	readStatBoardRows,
	readStatSheet,
	STAT_TOTALS,
} from "../stat-totals-store";
import { readBoardSummaries } from "../steam-friends";
import { readRenownConfig } from "../store";
import { seasonInForce } from "../tunables-store";

// MvM stats (game-data mvm-stats.ts), all public:
//   GET /api/renown/stats/player/:steamId   one merc's career and season,
//                                           and where they stand in the
//                                           class stats (class-stats.ts),
//                                           and their canteens by kind
//   GET /api/renown/stats/board?stat=&scope=career|season&country=&region=
//   GET /api/renown/stats/community         every merc's totals added up
// The totals are kept by stat-totals-store.ts from the game servers' syncs.

const TTL_MS = 30_000;
const PUBLIC = {
	"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
} as const;
const UNAVAILABLE = "MvM stats are not available right now";
const STEAM_ID = /^[0-9]{17}$/;

const boardQuerySchema = z
	.object({
		country: z
			.string()
			.refine((code) => isCountryCode(code))
			.optional(),
		region: z.enum(PLAYER_REGION_IDS).optional(),
		scope: z.enum(STAT_SCOPES),
		stat: z.string().refine((stat) => isCatalogStatKey(stat)),
	})
	.strict();

const keepBoards = () => new TtlCache<StatBoardAnswer>(TTL_MS, 500);
let boardCache = keepBoards();

/** Empties the kept boards, for tests. */
export function forgetStatBoards(): void {
	boardCache = keepBoards();
}

const classStatCache = new TtlCache<Record<StatScope, ClassStatTotals[]>>(
	TTL_MS,
	1
);
const communityCache = new TtlCache<CommunityStatsAnswer>(TTL_MS, 1);

const seasonNow = Effect.gen(function* () {
	const config = yield* readRenownConfig;
	const now = yield* Clock.currentTimeMillis;
	return { now, seasonNumber: seasonInForce(config, new Date(now)).number };
});

/** Every merc's class stats, read at most once per TTL_MS. Null when they
 *  cannot be read: the sheet is then sent without the standings. */
const classStatField = Effect.fn("classStatField")(function* (
	seasonNumber: number,
	now: number
) {
	const key = String(seasonNumber);
	const kept = classStatCache.get(key, now);
	if (kept) {
		return kept;
	}
	const database = yield* Database;
	const field = yield* database
		.run((db) => readClassStatTotals(db, seasonNumber))
		.pipe(softly("Renown could not read the class stat standings", () => null));
	if (field) {
		classStatCache.set(key, field, now);
	}
	return field;
});

/** Steam names for the board; a Steam failure keeps the fallback names. */
function withNames<T extends { displayName: string; steamId: string }>(
	rows: readonly T[],
	now: number
) {
	return Effect.promise(() =>
		readBoardSummaries(
			rows.map((row) => row.steamId),
			now
		).catch(() => new Map<string, { displayName: string }>())
	).pipe(
		Effect.map((names) =>
			rows.map((row) => ({
				...row,
				displayName: names.get(row.steamId)?.displayName || row.displayName,
			}))
		)
	);
}

export function registerMvmStatsRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/stats/player/:steamId",
		route(
			Effect.fn("GET /api/renown/stats/player/:steamId")(function* (c) {
				const steamId = c.req.param("steamId") ?? "";
				if (!STEAM_ID.test(steamId)) {
					return yield* refuse(400, "Invalid Steam ID");
				}
				const { now, seasonNumber } = yield* seasonNow;
				const [named] = yield* withNames(
					[{ displayName: `Steam ${steamId.slice(-6)}`, steamId }],
					now
				);
				const database = yield* Database;
				const sheet = yield* database
					.run((db) =>
						readStatSheet(
							db,
							steamId,
							seasonNumber,
							named?.displayName ?? `Steam ${steamId.slice(-6)}`
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				const field = yield* classStatField(seasonNumber, now);
				const canteens = yield* database
					.run((db) => readCareerCanteens(db, steamId))
					.pipe(
						softly(
							"Renown could not read the canteens by kind",
							() => undefined
						)
					);
				const counted = canteens ? { ...sheet, canteens } : sheet;
				const answer: ClassStatSheet = field
					? {
							...counted,
							classRanks: {
								career: classStatStandings(field.career, {
									counts: sheet.career,
									steamId,
								}),
								season: classStatStandings(field.season, {
									counts: sheet.season,
									steamId,
								}),
							},
						}
					: counted;
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/stats/board",
		route(
			Effect.fn("GET /api/renown/stats/board")(function* (c) {
				const country = c.req.query("country");
				const query = yield* decode(
					boardQuerySchema,
					{
						...(country ? { country: country.toUpperCase() } : {}),
						region: c.req.query("region") || undefined,
						scope: c.req.query("scope") ?? "career",
						stat: c.req.query("stat") ?? "",
					},
					400,
					"Invalid stat board"
				);
				const stat = query.stat as CatalogStatKey;
				const { now, seasonNumber } = yield* seasonNow;
				const key = `${stat}:${query.scope}:${seasonNumber}:${query.country ?? "*"}:${query.region ?? "*"}`;
				const kept = boardCache.get(key, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				// The country's or region's mercs are picked before the top 50 is cut.
				const only = yield* boardMercs(query);
				const database = yield* Database;
				const rows = yield* database
					.run((db) =>
						readStatBoardRows(db, stat, query.scope, seasonNumber, only)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				const shown = yield* boardView(rows, query);
				const answer: StatBoardAnswer = {
					country: query.country ?? null,
					generatedAt: new Date(now).toISOString(),
					rows: yield* withNames(shown, now),
					scope: query.scope,
					seasonNumber,
					stat,
				};
				boardCache.set(key, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/stats/community",
		route(
			Effect.fn("GET /api/renown/stats/community")(function* (c) {
				const { now, seasonNumber } = yield* seasonNow;
				const key = String(seasonNumber);
				const kept = communityCache.get(key, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const database = yield* Database;
				const answer = yield* database
					.run((db) => readCommunityStats(db, seasonNumber, new Date(now)))
					.pipe(orUnavailable(UNAVAILABLE));
				communityCache.set(key, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}

/** The board reads sort by one stat; the merc lookup is by _id. */
export const ensureMvmStatsIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => db.collection(STAT_TOTALS).createIndex({ steamId: 1 }))
		.pipe(
			softly("Renown could not create the MvM stats index", () => undefined)
		);
});
