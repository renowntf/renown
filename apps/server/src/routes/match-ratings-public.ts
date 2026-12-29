import { countedMissionRatings, latestVotes } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Db } from "mongodb";

import { type AppEnv, orUnavailable, route } from "../http";
import { isFresh } from "../lib/fresh";
import { Database } from "../services/database";
import { readSiteVotes } from "../site-ratings-store";
import {
	MATCH_RATINGS,
	type MatchRatingValue,
	missionAnswers,
	type StoredMatchRating,
} from "./match-ratings";

// Public mission and map ratings: the end-of-match mission answers (Bad, Good,
// Very good) summed up per mission and per map, for the site's mission sheets
// and map records. How the match went is not in them, except in the ratings
// from when both were one question (match-ratings.ts). Only missions and maps
// with enough ratings are shown, so one merc cannot paint a mission red. Read
// from the store at most once a minute.
//
// Missions count the in-game answers and the site votes together, a merc's
// site vote taking the place of their latest in-game answer for it
// (countedMissionRatings in game-data). A map's own rating is its site votes
// (the map itself, one per merc); `fromMissions` keeps the sum of every
// mission played on it.

export const PUBLIC_RATING_MINIMUM = 5;
export const PUBLIC_RATING_CACHE_MS = 60_000;
const PUBLIC_RATING_LIMIT = 50_000;

const PUBLIC = {
	"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
};

export type PublicRatingKind = "maps" | "missions";

export interface PublicRating {
	/** Bad 0, Good 1, Very good 2, averaged: 0 to 2. */
	average: number;
	count: number;
	distribution: Record<MatchRatingValue, number>;
	/** Mission id, or map name for maps. */
	id: string;
	/** The map the mission is played on (the map itself for maps). */
	map: string;
	/** The same average on a 1 to 5 star scale: Bad 1, Good 3, Very good 5. */
	stars: number;
}

export interface PublicRatings {
	/** Maps only: the sum of every mission rated on each map. */
	fromMissions?: PublicRating[];
	/** Missions: in-game answers and site votes. Maps: the map's own votes. */
	items: PublicRating[];
	minimum: number;
	updatedAt: string;
}

type Row = Pick<StoredMatchRating, "map" | "mission" | "rating">;

function round(value: number, places: number): number {
	const scale = 10 ** places;
	return Math.round(value * scale) / scale;
}

/** Sums ratings per mission or map, keeping only those with enough ratings. */
export function summarizePublicRatings(
	rows: readonly Row[],
	kind: PublicRatingKind,
	minimum = PUBLIC_RATING_MINIMUM
): PublicRating[] {
	const groups = new Map<
		string,
		{ distribution: Record<MatchRatingValue, number>; map: string }
	>();
	for (const row of rows) {
		const id = kind === "maps" ? row.map : row.mission || row.map;
		if (!id) {
			continue;
		}
		const group = groups.get(id) ?? {
			distribution: { bad: 0, good: 0, very_good: 0 },
			map: row.map,
		};
		group.distribution[row.rating] += 1;
		groups.set(id, group);
	}
	const items: PublicRating[] = [];
	for (const [id, { distribution, map }] of groups) {
		const count = distribution.bad + distribution.good + distribution.very_good;
		if (count < minimum) {
			continue;
		}
		const average = (distribution.good + distribution.very_good * 2) / count;
		items.push({
			average: round(average, 2),
			count,
			distribution,
			id,
			map,
			stars: round(1 + average * 2, 1),
		});
	}
	return items.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

/** The mission rows that count: in-game answers and site mission votes. */
async function readMissionRows(db: Db): Promise<Row[]> {
	const [answers, votes] = await Promise.all([
		db
			.collection<StoredMatchRating>(MATCH_RATINGS)
			.find(
				{},
				{
					projection: {
						map: 1,
						mission: 1,
						missionRating: 1,
						ratedAt: 1,
						rating: 1,
						steamId: 1,
					},
				}
			)
			.sort({ ratedAt: -1 })
			.limit(PUBLIC_RATING_LIMIT)
			.toArray(),
		readSiteVotes(db, "mission", PUBLIC_RATING_LIMIT),
	]);
	return countedMissionRatings(
		missionAnswers(answers).map((row) => ({
			map: row.map,
			mission: row.mission,
			ratedAt: row.ratedAt.getTime(),
			rating: row.rating,
			steamId: row.steamId,
		})),
		votes.map((vote) => ({
			map: vote.map,
			mission: vote.target,
			ratedAt: vote.ratedAt.getTime(),
			rating: vote.rating,
			steamId: vote.steamId,
		}))
	);
}

/** A map's own rows: its site votes, one per merc. */
async function readMapVoteRows(db: Db): Promise<Row[]> {
	const votes = await readSiteVotes(db, "map", PUBLIC_RATING_LIMIT);
	return latestVotes(
		votes.map((vote) => ({ ...vote, ratedAt: vote.ratedAt.getTime() }))
	).map((vote) => ({ map: vote.target, mission: "", rating: vote.rating }));
}

async function readBody(
	db: Db,
	kind: PublicRatingKind
): Promise<Omit<PublicRatings, "minimum" | "updatedAt">> {
	const missions = await readMissionRows(db);
	if (kind === "missions") {
		return { items: summarizePublicRatings(missions, "missions") };
	}
	return {
		fromMissions: summarizePublicRatings(missions, "maps"),
		items: summarizePublicRatings(await readMapVoteRows(db), "maps"),
	};
}

const cache = new Map<PublicRatingKind, { at: number; body: PublicRatings }>();

/** Forgets the cached answers (tests). */
export function clearPublicRatingCache(): void {
	cache.clear();
}

export function registerPublicMatchRatingRoutes(app: Hono<AppEnv>): void {
	for (const kind of ["missions", "maps"] as const) {
		const path = `/api/renown/ratings/${kind}`;
		app.get(
			path,
			route(
				Effect.fn(`GET ${path}`)(function* (c) {
					const now = yield* Clock.currentTimeMillis;
					const cached = cache.get(kind);
					if (cached && isFresh(cached.at, now, PUBLIC_RATING_CACHE_MS)) {
						return c.json(cached.body, 200, PUBLIC);
					}
					const database = yield* Database;
					const sums = yield* database
						.run((db) => readBody(db, kind))
						.pipe(orUnavailable("Ratings are not available right now"));
					const body: PublicRatings = {
						...sums,
						minimum: PUBLIC_RATING_MINIMUM,
						updatedAt: new Date(now).toISOString(),
					};
					cache.set(kind, { at: now, body });
					return c.json(body, 200, PUBLIC);
				})
			)
		);
	}
}
