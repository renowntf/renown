import { isPlayerMissionServerName } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";
import { orUnavailable, refuse } from "./http";
import { Database } from "./services/database";
import { HEARTBEATS, workshopRuns } from "./workshop-run-store";

// A workshop mission pays nothing (#360): anyone can make an easy one. The
// plugin pauses the whole map as with cheats on, so it sends none of these
// reports. This is the second lock: every route a game server earns or
// records something with refuses the reports of such a map. What mercs earned
// before the server took the order still counts, as it is sent before the map
// changes.

const WORTH_NOTHING = "A workshop mission counts for nothing";

/**
 * Whether the server is on a workshop mission: it got the file of its order,
 * or its last heartbeat still names one after the run was over.
 */
async function onWorkshopMission(db: Db, serverId: string): Promise<boolean> {
	const run = await workshopRuns(db).findOne({ _id: serverId, open: true });
	if (run?.fetchedAt) {
		return true;
	}
	const row = await db
		.collection<StoredServerHeartbeat>(HEARTBEATS)
		.findOne({ serverId }, { projection: { missionId: 1 } });
	return isPlayerMissionServerName(row?.missionId);
}

/**
 * Refuses a game server's report from a workshop mission. `mission` is the
 * one the report names, if any. `unavailable` is the route's own answer when
 * the database does not answer: then nothing is taken either.
 */
export const refuseWorkshopReport = Effect.fnUntraced(function* (
	serverId: string,
	mission: string | null | undefined,
	unavailable: string
) {
	const refused =
		isPlayerMissionServerName(mission) ||
		(yield* (yield* Database)
			.run((db) => onWorkshopMission(db, serverId))
			.pipe(orUnavailable(unavailable)));
	if (refused) {
		return yield* refuse(409, WORTH_NOTHING);
	}
});
