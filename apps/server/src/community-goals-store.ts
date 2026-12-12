import {
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
	communityWeekAt,
	type RenownAdminConfig,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	type CommunityGoalAnswer,
	communityGoalAnswer,
	forgetCommunityBoards,
	readCommunityBoard,
} from "./community-goals-board";
import {
	COMMUNITY_MERC_TALLIES,
	COMMUNITY_REWARDS,
	COMMUNITY_TALLIES,
	COMMUNITY_VOTES,
	communityVoteId,
	currentCommunityGoals,
	type StoredVote,
} from "./community-goals-model";
import { settleCommunityGoalsSometimes } from "./community-goals-settle";
import { Database } from "./services/database";

// Community goals as the routes use them: reading the goals running now,
// voting, and the indexes. The collections and the goals in force are in
// community-goals-model.ts, counting in community-goals-tally.ts, reading a
// fight in community-goals-board.ts and paying it in
// community-goals-settle.ts. Everything is exported from here too.

export {
	type CommunityBoard,
	type CommunityFight,
	type CommunityGoalAnswer,
	COMMUNITY_TOP,
	communityGoalAnswer,
	forgetCommunityBoards,
	publicCommunityGoal,
	readCommunityBoard,
} from "./community-goals-board";
export {
	COMMUNITY_MARKS,
	COMMUNITY_MERC_TALLIES,
	COMMUNITY_REWARDS,
	COMMUNITY_SETTLEMENTS,
	COMMUNITY_TALLIES,
	COMMUNITY_VOTES,
	communityGoalBase,
	communityGoalSetup,
	communityHourOf,
	currentCommunityGoals,
	type StoredCommunityReward,
} from "./community-goals-model";
export {
	COMMUNITY_SETTLE_GRACE_MS,
	forgetCommunitySettling,
	settleCommunityGoal,
	settleCommunityGoals,
	settleCommunityGoalsSometimes,
} from "./community-goals-settle";
export {
	addCommunityCounts,
	type CommunitySyncReport,
	communityCountKeys,
	communitySyncDeltas,
	tallyCommunityPunch,
	tallyCommunitySync,
} from "./community-goals-tally";

/** GET /api/renown/community-goals: the season goal and the weekly goal. */
export async function readCommunityGoals(
	db: Db,
	config: RenownAdminConfig,
	steamId: string | null,
	now: Date
): Promise<{ goals: CommunityGoalAnswer[] }> {
	await settleCommunityGoalsSometimes(db, config, now).catch(() => []);
	const goals: CommunityGoalAnswer[] = [];
	for (const goal of currentCommunityGoals(config, now)) {
		const board = await readCommunityBoard(db, goal, now.getTime());
		goals.push(
			await communityGoalAnswer(db, goal, board, steamId, now.getTime())
		);
	}
	return { goals };
}

export type CommunityVoteRefusal = { error: string; status: 400 | 404 | 409 };

/**
 * A merc's vote for this week of a running goal. One vote per merc and
 * week; while voting is open the merc may change it. Answers the goal as
 * the page shows it.
 */
export async function castCommunityVote(
	db: Db,
	config: RenownAdminConfig,
	steamId: string,
	goalId: string,
	optionId: string,
	now: Date
): Promise<CommunityGoalAnswer | CommunityVoteRefusal> {
	const goal = currentCommunityGoals(config, now).find(
		(entry) => entry.id === goalId
	);
	if (!goal) {
		return { error: "No such community contract running", status: 404 };
	}
	if (!goal.vote) {
		return { error: "This goal has no vote", status: 409 };
	}
	const at = now.getTime();
	const board = await readCommunityBoard(db, goal, at);
	const ballot = board.state.ballot;
	const week = communityWeekAt(goal, at);
	const opens = Date.parse(goal.startsAt) + week * COMMUNITY_WEEK_MS;
	const closes = Math.min(
		opens + goal.vote.hours * COMMUNITY_HOUR_MS,
		Date.parse(goal.endsAt)
	);
	if (
		!ballot ||
		ballot.week !== week ||
		board.state.status !== "active" ||
		at < opens ||
		at >= closes
	) {
		return { error: "Voting is closed for this week", status: 409 };
	}
	if (!ballot.options.some((option) => option.id === optionId)) {
		return { error: "That is not one of this week's options", status: 400 };
	}
	await db.collection<StoredVote>(COMMUNITY_VOTES).updateOne(
		{ _id: communityVoteId(goal.id, ballot.week, steamId) },
		{
			$set: { at: now, optionId },
			$setOnInsert: { goalId: goal.id, steamId, week: ballot.week },
		},
		{ upsert: true }
	);
	forgetCommunityBoards();
	const fresh = await readCommunityBoard(db, goal, at);
	return communityGoalAnswer(db, goal, fresh, steamId, at);
}

/** Indexes for community goals, created in the background at start. */
export const ensureCommunityGoalIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await db.collection(COMMUNITY_TALLIES).createIndex({ at: 1 });
			await db
				.collection(COMMUNITY_MERC_TALLIES)
				.createIndex({ at: 1, steamId: 1 });
			await db
				.collection(COMMUNITY_MERC_TALLIES)
				.createIndex({ steamId: 1, at: 1 });
			await db.collection(COMMUNITY_VOTES).createIndex({ goalId: 1, week: 1 });
			await db.collection(COMMUNITY_REWARDS).createIndex({ steamId: 1 });
			return "";
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the community goal indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
