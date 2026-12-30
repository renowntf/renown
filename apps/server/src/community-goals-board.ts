import {
	type CommunityGoalDefinition,
	type CommunityGoalState,
	type CommunityTally,
	type CommunityVotes,
	communityContribution,
	communityWeekAt,
	computeCommunityGoal,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	COMMUNITY_MERC_TALLIES,
	COMMUNITY_TALLIES,
	COMMUNITY_VOTES,
	communityHourOf,
	communityVoteId,
	type StoredTally,
	type StoredVote,
} from "./community-goals-model";
import { isFresh } from "./lib/fresh";
import { inFlight } from "./lib/in-flight";
import { isRecord } from "./lib/stored-values";
import { readBoardSummaries } from "./steam-friends";

// Reading a community goal's fight from the tallies and votes (see
// community-goals-model.ts for the collections), the short-lived cache of
// each fight's board, and the goal as the page gets it.

/** Top mercs shown on a goal. */
export const COMMUNITY_TOP = 10;

/** A goal's answer is kept this long before it is worked out again. */
const BOARD_TTL_MS = 30_000;

/** Most merc tally rows read for one goal. */
const MERC_ROW_LIMIT = 200_000;

interface MercDamage {
	bySource: Record<string, { count: number; damage: number }>;
	damage: number;
	steamId: string;
}

/** A fight's state and votes at one moment. */
export interface CommunityFight {
	state: CommunityGoalState;
	votes: CommunityVotes;
}

export interface CommunityBoard extends CommunityFight {
	/** When it was worked out. */
	at: number;
	/** Mercs with damage, hardest hitters first. */
	ranking: MercDamage[];
}

function countsOf(row: StoredTally): Record<string, number> {
	const counts: Record<string, number> = {};
	if (isRecord(row.counts)) {
		for (const [key, value] of Object.entries(row.counts)) {
			if (typeof value === "number" && Number.isFinite(value) && value > 0) {
				counts[key] = value;
			}
		}
	}
	return counts;
}

/** The tally range of a goal up to `until`: closed hours, and with `open`
 * the hour running now, dated `until` so it counts at once. */
function tallyFilter(
	goal: CommunityGoalDefinition,
	until: number,
	open: boolean
) {
	const start = Date.parse(goal.startsAt);
	const end = Date.parse(goal.endsAt);
	const last = open ? communityHourOf(until) : until;
	return { at: { $gt: new Date(start), $lte: new Date(Math.min(end, last)) } };
}

function asTally(row: StoredTally, until: number): CommunityTally {
	const at =
		row.at instanceof Date ? row.at.getTime() : Date.parse(String(row.at));
	return {
		at: new Date(Math.min(at, until)).toISOString(),
		counts: countsOf(row),
	};
}

async function readVotes(db: Db, goalId: string): Promise<CommunityVotes> {
	const rows = await db
		.collection<StoredVote>(COMMUNITY_VOTES)
		.find({ goalId })
		.toArray();
	const votes: Record<string, Record<string, number>> = {};
	for (const row of rows) {
		if (typeof row.optionId !== "string" || !Number.isInteger(row.week)) {
			continue;
		}
		const week = (votes[String(row.week)] ??= {});
		week[row.optionId] = (week[row.optionId] ?? 0) + 1;
	}
	return votes;
}

/** The fight at `until`, from the community's tallies and the votes. */
export async function workOutFight(
	db: Db,
	goal: CommunityGoalDefinition,
	until: number,
	open: boolean
): Promise<CommunityFight> {
	const [votes, tallies] = await Promise.all([
		readVotes(db, goal.id),
		db
			.collection<StoredTally>(COMMUNITY_TALLIES)
			.find(tallyFilter(goal, until, open))
			.sort({ at: 1 })
			.toArray(),
	]);
	const community = tallies.map((row) => asTally(row, until));
	return {
		state: computeCommunityGoal(goal, community, until, { votes }),
		votes,
	};
}

/** The fight at `until` and every merc's damage in it. */
export async function workOutBoard(
	db: Db,
	goal: CommunityGoalDefinition,
	until: number,
	open: boolean,
	fight?: CommunityFight
): Promise<CommunityBoard> {
	const filter = tallyFilter(goal, until, open);
	const [{ state, votes }, rows] = await Promise.all([
		fight ?? workOutFight(db, goal, until, open),
		db
			.collection<StoredTally>(COMMUNITY_MERC_TALLIES)
			.find(filter, { projection: { at: 1, counts: 1, steamId: 1 } })
			.limit(MERC_ROW_LIMIT)
			.toArray(),
	]);
	const byMerc = new Map<string, CommunityTally[]>();
	for (const row of rows) {
		if (typeof row.steamId !== "string") {
			continue;
		}
		const list = byMerc.get(row.steamId) ?? [];
		list.push(asTally(row, until));
		byMerc.set(row.steamId, list);
	}
	const ranking: MercDamage[] = [];
	for (const [steamId, tallies] of byMerc) {
		const { bySource, damage } = communityContribution(
			goal,
			state,
			tallies,
			votes
		);
		if (damage > 0) {
			ranking.push({ bySource, damage, steamId });
		}
	}
	// Ties go to the lower Steam id, so every reader ranks the same.
	ranking.sort(
		(a, b) => b.damage - a.damage || (a.steamId < b.steamId ? -1 : 1)
	);
	return { at: until, ranking, state, votes };
}

const boards = new Map<string, CommunityBoard>();
const building = inFlight<CommunityBoard>();
/** How often the kept answers were dropped. */
let dropped = 0;

/**
 * Drops every kept answer. After counts or votes change, and for tests. An
 * answer being worked out now can miss the change: whoever waits for it gets
 * it, but nobody joins it any more and it is not kept.
 */
export function forgetCommunityBoards(): void {
	dropped += 1;
	boards.clear();
	building.forget();
}

/**
 * The fight as the page shows it, kept for a few seconds. Requests at the same
 * moment wait for one answer.
 */
export async function readCommunityBoard(
	db: Db,
	goal: CommunityGoalDefinition,
	now: number
): Promise<CommunityBoard> {
	const key = `${goal.id}|${goal.startsAt}|${goal.endsAt}`;
	const kept = boards.get(key);
	if (kept && isFresh(kept.at, now, BOARD_TTL_MS)) {
		return kept;
	}
	return await building.share(key, async () => {
		const before = dropped;
		const board = await workOutBoard(db, goal, now, true);
		if (before === dropped) {
			if (boards.size > 32) {
				boards.clear();
			}
			boards.set(key, board);
		}
		return board;
	});
}

export interface CommunityGoalAnswer {
	contributors: number;
	definition: CommunityGoalDefinition;
	me: {
		bySource: Record<string, { count: number; damage: number }>;
		damage: number;
		rank: number | null;
		vote: string | null;
	} | null;
	state: CommunityGoalState;
	top: { damage: number; displayName: string; rank: number }[];
}

/**
 * A goal as the page gets it. The seed and the bulletin pool stay here:
 * with the seed anyone could run planCommunityGoal and see every Crit Hour
 * the goal keeps unannounced and every bulletin before it opens. The state
 * already shows those once they start, and the site needs neither. The
 * seed only picks voice lines on the site, so the goal id stands in.
 */
export function publicCommunityGoal(
	goal: CommunityGoalDefinition
): CommunityGoalDefinition {
	const { sabotage: _sabotage, seed: _seed, ...shown } = goal;
	return { ...shown, seed: goal.id };
}

/** The goal as the page gets it, with the merc's own place when signed in. */
export async function communityGoalAnswer(
	db: Db,
	goal: CommunityGoalDefinition,
	board: CommunityBoard,
	steamId: string | null,
	now: number
): Promise<CommunityGoalAnswer> {
	const top = board.ranking.slice(0, COMMUNITY_TOP);
	const week = communityWeekAt(goal, now);
	const [names, vote] = await Promise.all([
		readBoardSummaries(
			top.map((entry) => entry.steamId),
			now
		).catch(() => new Map<string, { displayName: string }>()),
		steamId
			? db
					.collection<StoredVote>(COMMUNITY_VOTES)
					.findOne({ _id: communityVoteId(goal.id, week, steamId) })
			: null,
	]);
	let me: CommunityGoalAnswer["me"] = null;
	if (steamId) {
		const place = board.ranking.findIndex((entry) => entry.steamId === steamId);
		const mine = place >= 0 ? board.ranking[place] : undefined;
		me = {
			bySource: mine?.bySource ?? {},
			damage: mine?.damage ?? 0,
			rank: mine ? place + 1 : null,
			vote: typeof vote?.optionId === "string" ? vote.optionId : null,
		};
	}
	return {
		contributors: board.ranking.length,
		definition: publicCommunityGoal(goal),
		me,
		state: board.state,
		top: top.map((entry, index) => ({
			damage: entry.damage,
			displayName:
				names.get(entry.steamId)?.displayName ??
				`Steam ${entry.steamId.slice(-6)}`,
			rank: index + 1,
		})),
	};
}
