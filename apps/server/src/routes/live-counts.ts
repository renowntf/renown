import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { type AppEnv, orUnavailable, route, runtime } from "../http";
import {
	currentLiveCounts,
	loadLiveServers,
	onLobbyDeadline,
} from "../live-counts";
import { Database } from "../services/database";
import { Queue } from "../services/queue";
import { NO_STORE } from "./game-server-shared";

// Live counts (game-data live-counts.ts): how many mercs queue, play and
// have the chat open. A page reads them here once and then follows the
// topic `live-counts` of the event stream (routes/events.ts) for changes.

const UNAVAILABLE = "Live counts are not available right now";

export function registerLiveCountRoutes(app: Hono<AppEnv>): void {
	// Tickets nobody refreshes run out with no request: the lobby is then
	// worked out once more, which notes the new numbers (live-counts.ts).
	onLobbyDeadline(() => {
		runtime.runFork(Queue.use((queue) => queue.lobby).pipe(Effect.ignore));
	});

	app.get(
		"/api/renown/live-counts",
		route(
			Effect.fn("GET /api/renown/live-counts")(function* (c) {
				const database = yield* Database;
				const queue = yield* Queue;
				const now = yield* Clock.currentTimeMillis;
				// After a restart: the servers from their stored heartbeats, and
				// the lobby from the queue. Both note themselves in live-counts.
				yield* database
					.run((db) => loadLiveServers(db, now))
					.pipe(orUnavailable(UNAVAILABLE));
				yield* queue.lobby.pipe(orUnavailable(UNAVAILABLE));
				return c.json(currentLiveCounts(now), 200, NO_STORE);
			})
		)
	);
}
