// The per-board gate (game-data board-kinds.ts) and the picker answers beside
// it. All public, read only, the same for everyone and cached briefly, so a
// board's first stored row opens it within a couple of minutes, with no
// deploy (the keeps add up; the level and weapon boards have one more):
//   GET /api/renown/records/open           { open, kinds }: one word per kind,
//                                          open while any page is
//   GET /api/renown/records/mercs?ids=     the mercs with a records page
//   GET /api/renown/records/level-picks    the level boards with rows
//   GET /api/renown/records/board-picks?missionId=&track=&period=
//                                          one mission track's boards with rows;
//                                          period adds an earlier season

import {
	anyPageOpen,
	BOARD_GATE_KEEP_MS,
	BOARD_PICKS_PATH,
	type BoardPicksAnswer,
	isTimerTrack,
	LEVEL_PICKS_PATH,
	MERC_PAGES_MAX,
	MERC_PAGES_PATH,
	type MercPagesAnswer,
	RECORDS_GATE_PATH,
	type RecordsGateAnswer,
	STEAM_ID_PATTERN,
	type TimerTrack,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	readBoardPicks,
	readLevelPicks,
	readMercPages,
} from "../board-picks-store";
import { readBoardKinds } from "../game-records";
import { type AppEnv, decode, route } from "../http";
import { currentSeasonId } from "./timer";
import { missionIdSchema, periodSchema, queryOf } from "./timer-schemas";

const KEEP_SECONDS = BOARD_GATE_KEEP_MS / 1000;

const PUBLIC = {
	"Cache-Control": `public, max-age=${KEEP_SECONDS}, stale-while-revalidate=${KEEP_SECONDS}`,
} as const;

const mercsQuerySchema = z
	.string()
	.transform((ids) => ids.split(","))
	.pipe(z.array(z.string().regex(STEAM_ID_PATTERN)).min(1).max(MERC_PAGES_MAX));

const boardPicksQuerySchema = z
	.object({
		missionId: missionIdSchema,
		period: periodSchema.optional(),
		track: z.custom<TimerTrack>(isTimerTrack),
	})
	.strict();

export function registerRecordsGateRoutes(app: Hono<AppEnv>): void {
	app.get(
		RECORDS_GATE_PATH,
		route(
			Effect.fn("GET /api/renown/records/open")(function* (c) {
				const kinds = yield* readBoardKinds();
				const answer: RecordsGateAnswer = { kinds, open: anyPageOpen(kinds) };
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		MERC_PAGES_PATH,
		route(
			Effect.fn("GET /api/renown/records/mercs")(function* (c) {
				const ids = yield* decode(
					mercsQuerySchema,
					c.req.query("ids") ?? "",
					400,
					"Invalid Steam IDs"
				);
				const answer: MercPagesAnswer = {
					mercs: yield* readMercPages([...new Set(ids)]),
				};
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		LEVEL_PICKS_PATH,
		route(
			Effect.fn("GET /api/renown/records/level-picks")(function* (c) {
				return c.json(yield* readLevelPicks(), 200, PUBLIC);
			})
		)
	);

	app.get(
		BOARD_PICKS_PATH,
		route(
			Effect.fn("GET /api/renown/records/board-picks")(function* (c) {
				const query = yield* decode(
					boardPicksQuerySchema,
					queryOf(c, ["missionId", "period", "track"]),
					400,
					"Invalid mission board"
				);
				const seasonId = yield* currentSeasonId;
				const answer: BoardPicksAnswer = {
					boards: yield* readBoardPicks(
						query.missionId,
						query.track,
						query.period ? [seasonId, query.period] : [seasonId]
					),
				};
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}
