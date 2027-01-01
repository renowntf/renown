import { Effect } from "effect";

import { softly } from "./lib/or-default";
import { notifyDb } from "./notification-store";
import type { Database } from "./services/database";
import { staffToTell } from "./staff-store";

// The card owners and admins get when a server started on demand did not come
// up. staff-alert.ts cannot tell them: it leaves out servers Renown released.

export const alertFailedStart = (
	database: Database["Service"],
	failedAt: number
): Effect.Effect<void> =>
	database
		.run(async (db) => {
			for (const steamId of await staffToTell(db)) {
				await notifyDb(
					db,
					steamId,
					{
						body: "Renown started the game server for players, but it did not come up. They were told and left the queue. Look at the machine: it may be on, and billed, without a game on it.",
						dedupeKey: `server-start-failed:${failedAt}`,
						kind: "announcement",
						link: "/admin/servers",
						title: "The game server did not start",
					},
					new Date(failedAt)
				);
			}
		})
		.pipe(
			softly("Renown could not tell staff of a failed start", () => undefined)
		);
