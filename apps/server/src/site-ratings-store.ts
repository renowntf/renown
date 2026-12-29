import {
	type CrowdRatingKind,
	type CrowdRatingValue,
	findPlayedRun,
	type MyCrowdRating,
	myMissionRating,
	type PlayedRun,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	MATCH_RATINGS,
	missionAnswers,
	type StoredMatchRating,
} from "./routes/match-ratings";
import { RUN_SESSIONS } from "./run-stats";

// Ratings given on the site (see routes/site-ratings.ts and game-data
// crowd-ratings.ts). A merc who has played a mission rates it on its mission
// sheet or on the end screen of a run; a merc who has played any mission of
// a map rates the map itself. One vote per merc and mission, one per merc
// and map; rating again replaces it. Kept apart from the in-game answers in
// renown_match_ratings, and summed with them by match-ratings-public.ts.

export const SITE_RATINGS = "renown_site_ratings";

/** How many of a merc's runs the played-check reads, newest first. */
const PLAYED_RUNS_LIMIT = 5000;
/** How many in-game answers of one merc for one mission are read. */
const MY_ANSWERS_LIMIT = 200;

export type SiteRatingKind = "map" | "mission";

export interface StoredSiteRating {
	/** kind:steamId:target */
	_id: string;
	kind: SiteRatingKind;
	/** The map: for a mission, the map the merc played it on. */
	map: string;
	ratedAt: Date;
	rating: CrowdRatingValue;
	steamId: string;
	/** The mission's or map's rating key. */
	target: string;
}

export function siteRatingKind(kind: CrowdRatingKind): SiteRatingKind {
	return kind === "maps" ? "map" : "mission";
}

/** The missions and maps a merc has a reported run on, newest first. */
export async function readPlayedRuns(
	db: Db,
	steamId: string
): Promise<PlayedRun[]> {
	const rows = await db
		.collection(RUN_SESSIONS)
		.find({ steamId }, { projection: { map: 1, missionId: 1 } })
		.sort({ syncedAt: -1 })
		.limit(PLAYED_RUNS_LIMIT)
		.toArray();
	return rows.map((row) => ({
		map: typeof row.map === "string" ? row.map : "",
		missionId: typeof row.missionId === "string" ? row.missionId : "",
	}));
}

export type SaveSiteRatingResult =
	| { error: string; status: 403 }
	| {
			saved: {
				id: string;
				kind: CrowdRatingKind;
				rating: CrowdRatingValue;
				ratedAt: string;
			};
	  };

/** Saves a merc's vote, only for a mission or map they have played. */
export async function saveSiteRating(
	db: Db,
	input: {
		kind: CrowdRatingKind;
		now: number;
		rating: CrowdRatingValue;
		steamId: string;
		target: string;
	}
): Promise<SaveSiteRatingResult> {
	const runs = await readPlayedRuns(db, input.steamId);
	const played = findPlayedRun(runs, input.kind, input.target);
	if (!played) {
		return { error: "Play it to rate it", status: 403 };
	}
	const kind = siteRatingKind(input.kind);
	const ratedAt = new Date(input.now);
	await db.collection<StoredSiteRating>(SITE_RATINGS).updateOne(
		{ _id: `${kind}:${input.steamId}:${input.target}` },
		{
			$set: {
				kind,
				map: input.kind === "maps" ? input.target : played.map,
				ratedAt,
				rating: input.rating,
				steamId: input.steamId,
				target: input.target,
			},
		},
		{ upsert: true }
	);
	return {
		saved: {
			id: input.target,
			kind: input.kind,
			rating: input.rating,
			ratedAt: ratedAt.toISOString(),
		},
	};
}

export interface MyRatingAnswer extends MyCrowdRating {
	id: string;
	played: boolean;
}

/** A merc's own mission and map ratings, for the site's pickers. */
export async function readMyRatings(
	db: Db,
	steamId: string | null,
	query: { map: string | null; mission: string | null; runId: string | null }
): Promise<{ map: MyRatingAnswer | null; mission: MyRatingAnswer | null }> {
	const none = { from: null, rating: null } as const;
	if (!steamId) {
		return {
			map: query.map ? { id: query.map, played: false, ...none } : null,
			mission: query.mission
				? { id: query.mission, played: false, ...none }
				: null,
		};
	}
	const runs = await readPlayedRuns(db, steamId);
	const votes = db.collection<StoredSiteRating>(SITE_RATINGS);
	let mission: MyRatingAnswer | null = null;
	if (query.mission) {
		const [vote, answers] = await Promise.all([
			votes.findOne({ _id: `mission:${steamId}:${query.mission}` }),
			db
				.collection<StoredMatchRating>(MATCH_RATINGS)
				.find({ mission: query.mission, steamId })
				.sort({ ratedAt: -1 })
				.limit(MY_ANSWERS_LIMIT)
				.toArray(),
		]);
		const mine = myMissionRating(
			missionAnswers(answers).map((answer) => ({
				ratedAt: answer.ratedAt.getTime(),
				rating: answer.rating,
				runId: answer.runId,
			})),
			vote ? { ratedAt: vote.ratedAt.getTime(), rating: vote.rating } : null,
			query.runId
		);
		mission = {
			id: query.mission,
			played: findPlayedRun(runs, "missions", query.mission) !== null,
			...mine,
		};
	}
	let map: MyRatingAnswer | null = null;
	if (query.map) {
		const vote = await votes.findOne({ _id: `map:${steamId}:${query.map}` });
		map = {
			from: vote ? "site" : null,
			id: query.map,
			played: findPlayedRun(runs, "maps", query.map) !== null,
			rating: vote?.rating ?? null,
		};
	}
	return { map, mission };
}

/** Every site vote of one kind, newest first, for the public sums. */
export async function readSiteVotes(
	db: Db,
	kind: SiteRatingKind,
	limit: number
): Promise<StoredSiteRating[]> {
	return await db
		.collection<StoredSiteRating>(SITE_RATINGS)
		.find({ kind })
		.sort({ ratedAt: -1 })
		.limit(limit)
		.toArray();
}

/** Index for the public sums, created in the background at start. */
export async function createSiteRatingIndexes(db: Db): Promise<void> {
	await db.collection(SITE_RATINGS).createIndex({ kind: 1, ratedAt: -1 });
	await db
		.collection(MATCH_RATINGS)
		.createIndex({ steamId: 1, mission: 1, ratedAt: -1 });
}
