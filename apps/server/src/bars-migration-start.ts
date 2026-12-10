import { Effect } from "effect";

import { describeBarsMigration, migrateToBars } from "./bars-migration";
import { Database } from "./services/database";

/**
 * The bars migration (bars-migration.ts) as the server runs it at start,
 * before any route serves. Its counts go in the log. A failed run is logged
 * and the server starts anyway; the next start runs it again.
 */
export const migrateBarsAtStart = Effect.gen(function* () {
	const database = yield* Database;
	yield* Effect.logInfo("Australium bars migration starting");
	const result = yield* database.run((db) =>
		migrateToBars(db, { dryRun: false })
	);
	for (const line of describeBarsMigration(result)) {
		yield* Effect.logInfo(line);
	}
	const totals = result.walletTotals;
	if (totals.before !== totals.after) {
		yield* Effect.logWarning(
			`Wallet totals differ: ${totals.before} before, ${totals.after} after`
		);
	}
}).pipe(
	Effect.catchCause((cause) =>
		Effect.logError("The Australium bars migration failed", cause)
	)
);
