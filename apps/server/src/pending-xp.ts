import { Effect } from "effect";
import type { Db } from "mongodb";

import { type StoredXpGrant, XP_GRANTS } from "./birthday-records";
import { nonNegativeNumber } from "./domain";
import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

// XP the website granted a merc (daily duty, community goals, birthday cake)
// that no game server has paid yet. The merc's next game server sync pays it
// (claimXpGrants in birthday-gifts.ts); until then the portal shows it as
// waiting, apart from their season level and XP.

/** The XP of every grant this merc is still owed. */
export async function unpaidXp(db: Db, steamId: string): Promise<number> {
	const grants = await db
		.collection<StoredXpGrant>(XP_GRANTS)
		.find({ paidAt: null, steamId }, { projection: { xp: 1 } })
		.toArray();
	return grants.reduce(
		(total, grant) => total + Math.trunc(nonNegativeNumber(grant.xp)),
		0
	);
}

/**
 * `unpaidXp` as an Effect for the portal's reads. A merc without Steam is
 * owed nothing, and a failed read shows no waiting XP.
 */
export const readPendingXp = Effect.fn("readPendingXp")(
	function* (steamId: string | undefined) {
		if (!steamId) {
			return 0;
		}
		const database = yield* Database;
		return yield* database.run((db) => unpaidXp(db, steamId));
	},
	orDefault(() => 0)
);
