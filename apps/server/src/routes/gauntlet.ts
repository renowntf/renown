import {
	GAUNTLET_MAX_MERCS,
	type GauntletBoardAnswer,
	type GauntletSeed,
	gauntletMapRoutes,
	gauntletPopfileName,
	gauntletTierOf,
	generateGauntletMission,
	getPlaylistState,
	parseGauntletSeed,
	renderGauntletPopfile,
	rollGauntletMissionSeed,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	ensureGauntletBoardIndex,
	nameGauntletBoard,
	readGauntletBoard,
} from "../gauntlet-board-store";
import { type AppEnv, orUnavailable, refuse, route } from "../http";
import { TtlCache } from "../run-stats";
import { Database } from "../services/database";
import { readRenownConfig } from "../store";

// The Gauntlet board on Records: GET /api/renown/gauntlet/board, the deepest
// runs of this Gauntlet week and of all time (gauntlet-board-store.ts), all
// of them or only the runs of one seed (?seed=). The same for every visitor,
// so it is kept in memory for 30 seconds.
//
// The generated mission of a run: GET /api/renown/gauntlet/mission.pop
// (game-data gauntlet-procgen.ts). The plugin asks for one at the start of a
// Gauntlet run and loads it; with ?seed= it is that seed's mission again.

const TTL_MS = 30_000;
const PUBLIC = {
	"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
} as const;
const boardCache = new TtlCache<GauntletBoardAnswer>(TTL_MS, 64);

/** Random numbers from 0 to 1 from the system's secure source. */
function secureRandom(): number {
	const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
	return value / 4_294_967_296;
}

export function registerGauntletRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/gauntlet/board",
		route(
			Effect.fn("GET /api/renown/gauntlet/board")(function* (c) {
				const raw = c.req.query("seed");
				const seed = raw ? parseGauntletSeed(raw) : null;
				if (raw && !seed) {
					return yield* refuse(400, "That is not a Gauntlet seed");
				}
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const config = yield* readRenownConfig.pipe(
					orUnavailable("Could not read the Gauntlet board")
				);
				const day = getPlaylistState("gauntlet", new Date(now), config).current;
				const key = `${day.key}:${seed?.code ?? ""}`;
				const kept = boardCache.get(key, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const board = yield* database
					.run(async (db) => {
						await ensureGauntletBoardIndex(db);
						return readGauntletBoard(
							db,
							day.key,
							new Date(day.startsAt),
							seed?.code ?? null
						);
					})
					.pipe(orUnavailable("Could not read the Gauntlet board"));
				const answer = yield* nameGauntletBoard(board);
				boardCache.set(key, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/gauntlet/mission.pop",
		route(
			Effect.fn("GET /api/renown/gauntlet/mission.pop")(function* (c) {
				const map = (c.req.query("map") ?? "").toLowerCase();
				if (!gauntletMapRoutes(map)) {
					return yield* refuse(
						422,
						"Generated Gauntlet missions do not cover this map"
					);
				}
				const raw = c.req.query("seed");
				let seed: GauntletSeed | null;
				if (raw) {
					seed = parseGauntletSeed(raw);
					if (!seed) {
						return yield* refuse(400, "That is not a Gauntlet seed");
					}
				} else {
					const mercs = Number(c.req.query("mercs") ?? "");
					const squad =
						Number.isInteger(mercs) &&
						mercs >= 1 &&
						mercs <= GAUNTLET_MAX_MERCS;
					if (!squad) {
						return yield* refuse(
							400,
							`mercs must be 1 to ${GAUNTLET_MAX_MERCS}`
						);
					}
					const tier = gauntletTierOf(c.req.query("mission") ?? "");
					seed = rollGauntletMissionSeed(mercs, tier, secureRandom);
				}
				const mission = generateGauntletMission(seed, map);
				if (!mission) {
					return yield* refuse(
						422,
						"Generated Gauntlet missions do not cover this map"
					);
				}
				return c.body(renderGauntletPopfile(mission), 200, {
					// A seed's mission never changes; a rolled one is this
					// request's alone.
					"Cache-Control": raw
						? "public, max-age=86400, immutable"
						: "no-store",
					"Content-Type": "text/plain; charset=utf-8",
					"X-Renown-Popfile": gauntletPopfileName(map, mission.code),
					"X-Renown-Seed": mission.code,
				});
			})
		)
	);
}
