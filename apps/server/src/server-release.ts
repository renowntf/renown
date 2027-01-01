import { Effect } from "effect";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";
import { softly } from "./lib/or-default";
import { PRIVATE_SERVERS } from "./private-server-store";
import type { Database } from "./services/database";
import { workshopRuns } from "./workshop-run-store";

// The last look right before the machine of an empty server is released: it
// would put everyone on it out of the game. It reads the database again, for
// what came in while the release was decided. Anything that says somebody is
// there, or may be, keeps the machine on.

/** A server that reported before this long ago says nothing about now. */
const REPORT_FRESH_MS = 60_000;

async function looksEmpty(
	db: Db,
	serverId: string,
	now: Date
): Promise<boolean> {
	const [row, match, slot, claim, run] = await Promise.all([
		db
			.collection<StoredServerHeartbeat>("renown_server_heartbeats")
			.findOne({ serverId }),
		// A heartbeat counts no spectators. The live report has them, and its
		// row goes when the last person leaves (routes/live.ts).
		db
			.collection<{ _id: string }>("renown_live_matches")
			.findOne({ _id: serverId }),
		db.collection("renown_queue_tickets").findOne({
			"match.expiresAt": { $gt: now },
			"match.serverId": serverId,
		}),
		db.collection(PRIVATE_SERVERS).findOne({ serverId }),
		workshopRuns(db).findOne({ _id: serverId, open: true }),
	]);
	return (
		row !== null &&
		now.getTime() - row.syncedAt.getTime() < REPORT_FRESH_MS &&
		row.players === 0 &&
		!(match ?? slot ?? claim ?? run)
	);
}

/** Whether nobody is on the server, on the way to it or has it for a party. */
export const stillEmpty = (
	database: Database["Service"],
	serverId: string
): Effect.Effect<boolean> =>
	Effect.suspend(() =>
		database.run((db) => looksEmpty(db, serverId, new Date()))
	).pipe(
		softly(
			"Renown could not look at a server again before its release",
			() => false
		)
	);
