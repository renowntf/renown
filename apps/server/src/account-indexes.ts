import { Effect } from "effect";

import { ensureAccountHistoryIndexes } from "./account-history/ledger";
import { Database } from "./services/database";

// Better Auth's own collections. One Steam ID has one account, and one address
// one user: a merc's first join makes their account from two places at about
// the same moment (packages/auth/src/lib/steam-user.ts), and these indexes are
// what keep it to one. The names are the ones made on the live database first,
// so the start-up call finds them there instead of making a second index.

// biome-ignore assist/source/useSortedKeys: index key order matters
const STEAM_ACCOUNT_INDEX = { providerId: 1, accountId: 1 } as const;
/** The Steam account of a signed-in user (steam-account.ts), read by nearly
 *  every signed-in route. */
// biome-ignore assist/source/useSortedKeys: index key order matters
const USER_ACCOUNT_INDEX = { userId: 1, providerId: 1 } as const;

/** The account indexes, made at start with the other unique indexes, and
 *  those of the account history. */
export const ensureAccountIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			database.run((db) =>
				db.collection("account").createIndex(STEAM_ACCOUNT_INDEX, {
					name: "providerId_accountId_unique",
					unique: true,
				})
			),
			database.run((db) =>
				db
					.collection("user")
					.createIndex({ email: 1 }, { name: "email_unique", unique: true })
			),
			database.run((db) =>
				db.collection("account").createIndex(USER_ACCOUNT_INDEX)
			),
			// Better Auth finds the session of every signed-in request by its
			// token and makes no index of its own.
			database.run((db) => db.collection("session").createIndex({ token: 1 })),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} account indexes`
		);
	}
	yield* ensureAccountHistoryIndexes;
});
