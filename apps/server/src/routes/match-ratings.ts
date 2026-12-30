import { isModifierId, isPlaylistId, MODIFIERS } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Db } from "mongodb";
import { z } from "zod";
import { requireArea } from "../admin-access";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { refuseWorkshopReport } from "../workshop-run-guard";

// End-of-match ratings: when a run ends, the game asks every merc two things
// with Very good, Good or Bad: how the match was (how it went, the players),
// then how the mission was (the map, mission and mode). The game server sends
// the answers here with the run's map, mission, playlist and modifiers, first
// the match alone, then both. One of each per merc and run; rating again
// replaces them. Admins read the summary, to see which missions, playlists
// and modifiers people enjoy.
//
// Ratings from before there were two questions, and from a plugin that still
// asks one, have a `rating` and no `missionRating`. That one answer was about
// the match and the mission together, so it counts for both.

export const MATCH_RATINGS = "renown_match_ratings";

export const MATCH_RATINGS_VALUES = ["bad", "good", "very_good"] as const;
export type MatchRatingValue = (typeof MATCH_RATINGS_VALUES)[number];

const SCORE: Record<MatchRatingValue, number> = {
	bad: 0,
	good: 1,
	very_good: 2,
};

const CLOCK_SKEW_MS = 300_000;
const DAY_MS = 86_400_000;
const SUMMARY_LIMIT = 20_000;
const SUMMARY_DAYS = 14;
const SUMMARY_LATEST = 20;
const SUMMARY_TOP = 25;

export interface StoredMatchRating {
	/** steamId:runId */
	_id: string;
	completed: boolean;
	map: string;
	mission: string;
	/** Null when asked and not answered; not set on a one-question rating. */
	missionRating?: MatchRatingValue | null;
	mode: string;
	modifiers: string[];
	playlist: string | null;
	ratedAt: Date;
	/** The match; the mission too on a one-question rating. */
	rating: MatchRatingValue;
	runId: string;
	serverId: string;
	steamId: string;
	wave: number;
}

/** What a merc thought of the mission, or null when they did not say. */
export function missionRatingOf(
	row: Pick<StoredMatchRating, "missionRating" | "rating">
): MatchRatingValue | null {
	return row.missionRating === undefined ? row.rating : row.missionRating;
}

/** The rows with a mission answer, each with that answer as its `rating`. */
export function missionAnswers<
	Row extends Pick<StoredMatchRating, "missionRating" | "rating">,
>(rows: readonly Row[]): (Row & { rating: MatchRatingValue })[] {
	return rows.flatMap((row) => {
		const rating = missionRatingOf(row);
		return rating ? [{ ...row, rating }] : [];
	});
}

const ratingSchema = z
	.object({
		completed: z.boolean(),
		map: z.string().regex(/^[a-z0-9_]{1,64}$/),
		mission: z.string().regex(/^[a-z0-9_-]{0,96}$/),
		// Empty until the merc answers the second question. An older plugin
		// does not send it.
		missionRating: z.enum([...MATCH_RATINGS_VALUES, ""]).optional(),
		mode: z.enum(["rift", "expedition", "aot"]),
		modifiers: z.array(z.string().max(32)).max(8),
		playlist: z.string().max(32),
		rating: z.enum(MATCH_RATINGS_VALUES),
		runId: z.string().regex(/^[a-z0-9_-]{1,96}$/),
		serverId: z.string().min(1).max(64),
		steamId: z.string().regex(/^[0-9]{17}$/),
		syncedAt: z.iso.datetime(),
		wave: z.number().int().min(0).max(1000),
	})
	.strict();

interface Tally {
	bad: number;
	count: number;
	good: number;
	/** Bad 0, Good 1, Very good 2, averaged: 0 to 2. */
	score: number;
	very_good: number;
}

function emptyTally(): Tally {
	return { bad: 0, count: 0, good: 0, score: 0, very_good: 0 };
}

function add(tally: Tally, rating: MatchRatingValue) {
	tally[rating] += 1;
	tally.count += 1;
}

function finish(tally: Tally): Tally {
	const total = tally.good * SCORE.good + tally.very_good * SCORE.very_good;
	return {
		...tally,
		score: tally.count > 0 ? Math.round((total / tally.count) * 100) / 100 : 0,
	};
}

function grouped(
	rows: readonly StoredMatchRating[],
	keysOf: (row: StoredMatchRating) => readonly string[]
): { key: string; tally: Tally }[] {
	const groups = new Map<string, Tally>();
	for (const row of rows) {
		for (const key of keysOf(row)) {
			const tally = groups.get(key) ?? emptyTally();
			add(tally, row.rating);
			groups.set(key, tally);
		}
	}
	return [...groups]
		.map(([key, tally]) => ({ key, tally: finish(tally) }))
		.sort(
			(a, b) => b.tally.count - a.tally.count || a.key.localeCompare(b.key)
		);
}

/** One side of the ratings, summed up: the match answers or the mission's. */
function summarize(rows: readonly StoredMatchRating[], now: number) {
	const total = emptyTally();
	const today = Math.floor(now / DAY_MS);
	const days = new Map<string, Tally>();
	for (let back = SUMMARY_DAYS - 1; back >= 0; back -= 1) {
		days.set(
			new Date((today - back) * DAY_MS).toISOString().slice(0, 10),
			emptyTally()
		);
	}
	for (const row of rows) {
		add(total, row.rating);
		const tally = days.get(row.ratedAt.toISOString().slice(0, 10));
		if (tally) {
			add(tally, row.rating);
		}
	}
	return {
		byDay: [...days].map(([day, tally]) => ({ day, ...finish(tally) })),
		byMission: grouped(rows, (row) => [row.mission || row.map]).slice(
			0,
			SUMMARY_TOP
		),
		byModifier: grouped(rows, (row) =>
			row.modifiers.length > 0 ? row.modifiers : ["none"]
		),
		byOutcome: grouped(rows, (row) => [row.completed ? "won" : "lost"]),
		byPlaylist: grouped(rows, (row) => [row.playlist ?? "none"]),
		total: finish(total),
	};
}

/**
 * The admin summary of every rating: the match answers at the top level, as
 * before there were two questions, and the mission answers under `mission`.
 */
export async function readMatchRatingSummary(db: Db, now: number) {
	const rows = await db
		.collection<StoredMatchRating>(MATCH_RATINGS)
		.find({})
		.sort({ ratedAt: -1 })
		.limit(SUMMARY_LIMIT)
		.toArray();
	return {
		...summarize(rows, now),
		latest: rows.slice(0, SUMMARY_LATEST).map((row) => ({
			completed: row.completed,
			map: row.map,
			mission: row.mission,
			missionRating: missionRatingOf(row),
			modifiers: row.modifiers,
			playlist: row.playlist,
			ratedAt: row.ratedAt.toISOString(),
			rating: row.rating,
			wave: row.wave,
		})),
		mission: summarize(missionAnswers(rows), now),
	};
}

export function registerMatchRatingRoutes(app: Hono<AppEnv>): void {
	// A merc's ratings of the run that just ended, from the game server.
	app.post(
		"/api/renown/match-rating",
		route(
			Effect.fn("POST /api/renown/match-rating")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Match rating endpoint is not configured"
				);
				yield* requireJson(c, "Match rating must be JSON");
				const rating = yield* decode(
					ratingSchema,
					yield* jsonBody(c),
					400,
					"Invalid match rating"
				);
				if (!gameServers.isKnown(rating.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				yield* refuseWorkshopReport(
					rating.serverId,
					rating.mission,
					"Could not save the match rating"
				);
				const now = yield* Clock.currentTimeMillis;
				if (Math.abs(now - Date.parse(rating.syncedAt)) > CLOCK_SKEW_MS) {
					return yield* refuse(
						409,
						"Rating timestamp is outside the accepted window"
					);
				}
				// Unknown modifier or playlist names are dropped, not stored.
				const modifiers = [...new Set(rating.modifiers.filter(isModifierId))];
				const playlist = isPlaylistId(rating.playlist) ? rating.playlist : null;
				// An empty mission answer never takes away one already given: the
				// two posts of a merc may arrive in either order.
				const missionAnswer = rating.missionRating
					? { missionRating: rating.missionRating }
					: {};
				const missionAsked =
					rating.missionRating === ""
						? { $setOnInsert: { missionRating: null } }
						: {};
				yield* database
					.run((db) =>
						db.collection<StoredMatchRating>(MATCH_RATINGS).updateOne(
							{ _id: `${rating.steamId}:${rating.runId}` },
							{
								$set: {
									completed: rating.completed,
									map: rating.map,
									mission: rating.mission,
									mode: rating.mode,
									modifiers,
									playlist,
									ratedAt: new Date(now),
									rating: rating.rating,
									runId: rating.runId,
									serverId: rating.serverId,
									steamId: rating.steamId,
									wave: rating.wave,
									...missionAnswer,
								},
								...missionAsked,
							},
							{ upsert: true }
						)
					)
					.pipe(orUnavailable("Could not save the match rating"));
				return c.json({ accepted: true }, 202);
			})
		)
	);

	// Every rating, summed up for the admin page.
	app.get(
		"/api/renown/admin/match-ratings",
		route(
			Effect.fn("GET /api/renown/admin/match-ratings")(function* (c) {
				yield* requireArea(c, "moderation");
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const summary = yield* database
					.run((db) => readMatchRatingSummary(db, now))
					.pipe(orUnavailable("Could not read the match ratings"));
				return c.json(
					{
						...summary,
						modifiers: MODIFIERS.map((m) => ({ id: m.id, label: m.label })),
					},
					200,
					{ "Cache-Control": "private, no-store" }
				);
			})
		)
	);
}

/** Index for the summary, created in the background at start. */
export const ensureMatchRatingIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => db.collection(MATCH_RATINGS).createIndex({ ratedAt: -1 }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the match rating index")
			),
			Effect.orElseSucceed(() => "")
		);
});
