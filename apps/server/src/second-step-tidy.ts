import { Effect } from "effect";
import type { Db, ObjectId } from "mongodb";

import { Database } from "./services/database";
import { storedUserIds } from "./steam-account";

// An account has one authenticator. Some accounts that were joined from two
// hold a second one whose first code was never entered, next to the finished
// one. Better Auth reads one row per account, so the finished one must be the
// only one there.

type StoredId = string | ObjectId;

interface StoredApp {
	_id: StoredId;
	userId: StoredId;
	verified?: boolean | null;
}

/**
 * Keeps the finished authenticator of each account that also has an
 * unfinished one, and marks the account as having it. An account with only an
 * unfinished one is left alone: its setup may still go on. The mark comes
 * first, so a run that stops halfway is finished by the next. Answers how many
 * accounts changed.
 */
export async function keepFinishedApps(db: Db): Promise<number> {
	const apps = db.collection<StoredApp>("twoFactor");
	const projection = { userId: 1, verified: 1 };
	const unfinished = await apps
		.find({ verified: false }, { projection })
		.toArray();
	if (unfinished.length === 0) {
		return 0;
	}
	const owners = [...new Set(unfinished.map(({ userId }) => String(userId)))];
	const finished = await apps
		.find(
			{
				userId: { $in: owners.flatMap(storedUserIds) },
				verified: { $ne: false },
			},
			{ projection }
		)
		.toArray();
	const kept = new Set(finished.map(({ userId }) => String(userId)));
	for (const userId of kept) {
		await db
			.collection<{ _id: StoredId; twoFactorEnabled?: boolean }>("user")
			.updateOne(
				{ _id: { $in: storedUserIds(userId) } },
				{ $set: { twoFactorEnabled: true } }
			);
		const extra = unfinished.filter((row) => String(row.userId) === userId);
		await apps.deleteMany({
			_id: { $in: extra.map(({ _id }) => _id) },
			verified: false,
		});
	}
	return kept.size;
}

/** `keepFinishedApps` once at start (index.ts); a failure waits for the next. */
export const keepFinishedAppsAtStart = Effect.gen(function* () {
	const database = yield* Database;
	const changed = yield* database.run(keepFinishedApps);
	if (changed > 0) {
		yield* Effect.logInfo(
			`Two-step sign-in: ${changed} accounts now hold one authenticator`
		);
	}
}).pipe(
	Effect.catchCause((cause) =>
		Effect.logWarning("The look at stored authenticators failed", cause)
	)
);
