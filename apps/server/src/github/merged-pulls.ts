import type { Db } from "mongodb";

import type { MergedPull } from "./contributors";

// Every pull request merged into renowntf/renown by a person, kept once:
// `_id` is "<repo>#<number>", so GitHub sending the same merge twice (a
// webhook redelivered, the re-check reading it again) changes nothing. A
// GitHub account counts as a contributor while it has one. The badge and the
// title go with the account's link (github/account-links-store.ts), so one
// GitHub account gives one title, whichever Steam account it is linked to.
// `renown_github_sync` remembers when GitHub was last read, and that the
// whole history was read once.

export const MERGED_PULLS = "renown_github_merged_pulls";
export const GITHUB_SYNC = "renown_github_sync";
const SYNC_ID = "renowntf/renown";

export interface StoredMergedPull {
	/** "<repo>#<number>". */
	_id: string;
	/** The GitHub user id of the author. */
	authorId: string;
	login: string;
	mergedAt: Date;
	number: number;
	recordedAt: Date;
	repo: string;
}

export interface StoredGithubSync {
	_id: string;
	/** When the whole history was read, or null before. */
	backfilledAt: Date | null;
	/** When GitHub's list was last read in full or in part. */
	checkedAt: Date | null;
}

function mergedPulls(db: Db) {
	return db.collection<StoredMergedPull>(MERGED_PULLS);
}

/**
 * Keeps merged pull requests not kept yet. Answers the GitHub ids with a
 * pull request kept just now.
 */
export async function recordMergedPulls(
	db: Db,
	pulls: readonly MergedPull[],
	now: Date
): Promise<string[]> {
	const fresh = new Set<string>();
	for (const pull of pulls) {
		const result = await mergedPulls(db).updateOne(
			{ _id: `${pull.repo}#${pull.number}` },
			{
				$setOnInsert: {
					authorId: pull.authorId,
					login: pull.login,
					mergedAt: pull.mergedAt,
					number: pull.number,
					recordedAt: now,
					repo: pull.repo,
				},
			},
			{ upsert: true }
		);
		if (result.upsertedCount > 0) {
			fresh.add(pull.authorId);
		}
	}
	return [...fresh];
}

/** How many merged pull requests a GitHub account has in Renown. */
export async function mergedPullCount(
	db: Db,
	githubId: string
): Promise<number> {
	return await mergedPulls(db).countDocuments({ authorId: githubId });
}

export async function readGithubSync(db: Db): Promise<StoredGithubSync> {
	return (
		(await db
			.collection<StoredGithubSync>(GITHUB_SYNC)
			.findOne({ _id: SYNC_ID })) ?? {
			_id: SYNC_ID,
			backfilledAt: null,
			checkedAt: null,
		}
	);
}

export async function markGithubSynced(
	db: Db,
	at: Date,
	backfilled: boolean
): Promise<void> {
	await db.collection<StoredGithubSync>(GITHUB_SYNC).updateOne(
		{ _id: SYNC_ID },
		{
			$set: { checkedAt: at, ...(backfilled ? { backfilledAt: at } : {}) },
			...(backfilled ? {} : { $setOnInsert: { backfilledAt: null } }),
		},
		{ upsert: true }
	);
}

/** The author index, created in the background at start. */
export async function ensureMergedPullIndexes(db: Db): Promise<void> {
	await mergedPulls(db).createIndex({ authorId: 1 });
}
