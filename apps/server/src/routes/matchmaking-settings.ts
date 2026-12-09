import {
	MATCHMAKING_SETTINGS_GAP_MS,
	PARTY_INVITE_MODES,
	PING_LIMIT_MAX,
	PING_LIMIT_MIN,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	requireSession,
	route,
} from "../http";
import { readSettings, saveSettings } from "../matchmaking-settings-store";
import { Database } from "../services/database";
import { PostMatch } from "../services/post-match";
import { Queue } from "../services/queue";
import { requireSteamId as steamIdOrRefuse } from "../steam-required";
import { requireOwnSite } from "./queue";

// Each player's matchmaking settings (game-data matchmaking-settings.ts).
// The site's reader and writer is apps/web use-matchmaking-settings.ts.
//
//   GET /api/renown/matchmaking-settings  { pingLimit, inviteMode,
//       ignoreInvites, autoQueue }
//   PUT /api/renown/matchmaking-settings  the same, every field; a site
//       older than `autoQueue` leaves it out and the stored one stays.
//       Signed in with Steam, from Renown, once a second at most. A new
//       ping limit counts for a ticket already waiting in the queue too.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Matchmaking settings are not available right now";
/** The limiter forgets everyone once it holds this many players. */
const MEMORY = 10_000;

const settingsSchema = z
	.object({
		// Optional: a site older than auto-queue sends the other three.
		autoQueue: z.boolean().optional(),
		ignoreInvites: z.boolean(),
		inviteMode: z.enum(PARTY_INVITE_MODES),
		pingLimit: z
			.number()
			.int()
			.min(PING_LIMIT_MIN)
			.max(PING_LIMIT_MAX)
			.nullable(),
	})
	.strict();

/** When each player last saved. */
const savedAt = new Map<string, number>();

/** Forgets the limiter (tests). */
export function clearMatchmakingSettingsLimiter(): void {
	savedAt.clear();
}

/** The signed-in player's Steam ID: settings follow the Steam account. */
const requireSteamId = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	return yield* steamIdOrRefuse(session.user.id, "matchmaking", PRIVATE, {
		steam64: true,
	});
});

export function registerMatchmakingSettingsRoutes(app: Hono<AppEnv>): void {
	const path = "/api/renown/matchmaking-settings";

	app.get(
		path,
		route(
			Effect.fn(`GET ${path}`)(function* (c) {
				const database = yield* Database;
				const steamId = yield* requireSteamId(c);
				const settings = yield* database
					.run((db) => readSettings(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(settings, 200, PRIVATE);
			})
		)
	);

	app.put(
		path,
		route(
			Effect.fn(`PUT ${path}`)(function* (c) {
				const database = yield* Database;
				const queue = yield* Queue;
				yield* requireOwnSite(c, "Matchmaking settings come from Renown only");
				const steamId = yield* requireSteamId(c);
				yield* requireJson(c, "Matchmaking settings must be JSON");
				const body = yield* decode(
					settingsSchema,
					yield* jsonBody(c),
					400,
					"Invalid matchmaking settings"
				);
				const now = yield* Clock.currentTimeMillis;
				const last = savedAt.get(steamId);
				if (last !== undefined && now - last < MATCHMAKING_SETTINGS_GAP_MS) {
					return yield* refuse(429, "Settings save once a second at most", {
						...PRIVATE,
						"Retry-After": "1",
					});
				}
				if (savedAt.size >= MEMORY) {
					savedAt.clear();
				}
				savedAt.set(steamId, now);
				const before = yield* database
					.run((db) => readSettings(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				const saved = yield* database
					.run((db) =>
						saveSettings(
							db,
							steamId,
							{ ...body, autoQueue: body.autoQueue ?? before.autoQueue },
							new Date(now)
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				yield* queue
					.notePingLimit(steamId, saved.pingLimit)
					.pipe(orUnavailable(UNAVAILABLE));
				// Auto-queue turned on or off: a countdown after a run follows.
				if (saved.autoQueue !== before.autoQueue) {
					yield* (yield* PostMatch)
						.settingChanged(steamId, saved.autoQueue)
						.pipe(orUnavailable(UNAVAILABLE));
				}
				return c.json(saved, 200, PRIVATE);
			})
		)
	);
}
