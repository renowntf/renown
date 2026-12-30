import {
	birthdayConfig,
	CAKE_WRAPS,
	cleanBirthday,
	DEFAULT_CAKE_WRAP,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type FriendNamer,
	openBirthdayCrate,
	readBirthdayStatus,
	repairBirthdayCrate,
	saveBirthday,
	sendCakeSlice,
	unwrapCakeSlice,
} from "../birthday-store";
import type { ApiError } from "../errors";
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
import { Database } from "../services/database";
import {
	readBoardSummaries,
	readFriendIds,
	readShownFriendIds,
} from "../steam-friends";
import { requireSteamId } from "../steam-required";
import { readRenownConfig } from "../store";
import { requireOwnSite } from "./queue";

// Birthdays: a merc's own day and Team Fortress's (see birthday-store.ts and
// game-data birthdays.ts). Every answer for the signed-in merc is the whole
// BirthdayStatus.
//
//   GET  /api/renown/birthday        the status
//   PUT  /api/renown/birthday        { month, day, show } sets it
//   POST /api/renown/birthday/open   opens this year's gift crate
//   POST /api/renown/birthday/cake   { steamId, wrap } sends a friend a
//                                    gift-wrapped slice
//   POST /api/renown/birthday/unwrap { steamId } unwraps that friend's slice

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Birthdays are not available right now";
const SITE_ONLY = "Birthdays take requests from Renown only";

const birthdayBodySchema = z
	.object({
		day: z.number().int(),
		month: z.number().int(),
		show: z.boolean().default(false),
	})
	.strict();
const STEAM_ID = z.string().regex(/^[0-9]{17}$/);
const cakeBodySchema = z
	.object({
		steamId: STEAM_ID,
		wrap: z.enum(CAKE_WRAPS).default(DEFAULT_CAKE_WRAP),
	})
	.strict();
const unwrapBodySchema = z.object({ steamId: STEAM_ID }).strict();

/** The page waits this long for new Steam names, after the friends list. */
const NAMES_WAIT_MS = 250;

/**
 * Steam names for the friends list. Known ones do not wait for Steam; a friend
 * Steam does not name in time is shown with the name on their birthday.
 */
const nameFriends =
	(now: number): FriendNamer =>
	async (steamIds) => {
		const summaries = await readBoardSummaries(steamIds, now, NAMES_WAIT_MS);
		return new Map(
			[...summaries.values()].map((summary) => [
				summary.steamId,
				{ image: summary.image, name: summary.displayName },
			])
		);
	};

/** The signed-in merc with their Steam id; birthdays need Steam. */
const requireMerc = Effect.fnUntraced(function* (c: AppContext) {
	const config = yield* readRenownConfig;
	if (!birthdayConfig(config).enabled) {
		return yield* refuse(404, "Birthdays are switched off", PRIVATE);
	}
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(session.user.id, "birthday", PRIVATE);
	const name = (session.user.name ?? "").trim().slice(0, 64);
	return {
		accountId: session.user.id,
		name: name || `Steam ${steamId.slice(-6)}`,
		steamId,
	};
});

/**
 * The status answer, with friends from Steam when Steam can be asked. What
 * must be written before the status is read goes in `first`; Steam is asked
 * for the friends meanwhile, and not waited for when it gave them before.
 */
const statusAnswer = Effect.fnUntraced(function* (
	c: AppContext,
	steamId: string,
	first: Effect.Effect<void, ApiError> = Effect.void
) {
	const database = yield* Database;
	const now = yield* Clock.currentTimeMillis;
	const [friends] = yield* Effect.all(
		[Effect.promise(() => readShownFriendIds(steamId, now)), first],
		{ concurrency: "unbounded" }
	);
	const status = yield* database
		.run((db) =>
			readBirthdayStatus(
				db,
				steamId,
				{ ids: friends.ids, name: nameFriends(now) },
				new Date(now)
			)
		)
		.pipe(orUnavailable(UNAVAILABLE));
	return c.json(status, 200, PRIVATE);
});

export function registerBirthdayRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/birthday",
		route(
			Effect.fn("GET /api/renown/birthday")(function* (c) {
				const database = yield* Database;
				const merc = yield* requireMerc(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				return yield* statusAnswer(
					c,
					merc.steamId,
					database
						.run((db) => repairBirthdayCrate(db, merc.steamId, now))
						.pipe(orUnavailable(UNAVAILABLE))
				);
			})
		)
	);

	app.put(
		"/api/renown/birthday",
		route(
			Effect.fn("PUT /api/renown/birthday")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const merc = yield* requireMerc(c);
				yield* requireJson(c, "A birthday must be JSON");
				const body = yield* decode(
					birthdayBodySchema,
					yield* jsonBody(c),
					400,
					"Invalid birthday"
				);
				const birthday = cleanBirthday(body);
				if (!birthday) {
					return yield* refuse(
						400,
						"That date is not in the calendar",
						PRIVATE
					);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) =>
						saveBirthday(db, merc, { birthday, show: body.show }, now)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				return yield* statusAnswer(c, merc.steamId);
			})
		)
	);

	app.post(
		"/api/renown/birthday/open",
		route(
			Effect.fn("POST /api/renown/birthday/open")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const merc = yield* requireMerc(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) => openBirthdayCrate(db, merc.steamId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if ("error" in result) {
					return yield* refuse(result.status, result.error, PRIVATE);
				}
				return yield* statusAnswer(c, merc.steamId);
			})
		)
	);

	app.post(
		"/api/renown/birthday/cake",
		route(
			Effect.fn("POST /api/renown/birthday/cake")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const merc = yield* requireMerc(c);
				yield* requireJson(c, "A slice of cake must be JSON");
				const { steamId: to, wrap } = yield* decode(
					cakeBodySchema,
					yield* jsonBody(c),
					400,
					"Invalid friend"
				);
				const nowMs = yield* Clock.currentTimeMillis;
				// Only Steam friends get cake, as Steam says right now.
				const friends = yield* Effect.promise(() =>
					readFriendIds(merc.steamId, nowMs)
				);
				const friendIds: readonly string[] = friends.ids;
				if (!friendIds.includes(to)) {
					return yield* refuse(
						409,
						friends.problem === "private"
							? "Your Steam friends list is private"
							: "Cake goes to Steam friends only",
						PRIVATE
					);
				}
				const refusal = yield* database
					.run((db) =>
						sendCakeSlice(
							db,
							{ name: merc.name, steamId: merc.steamId },
							to,
							new Date(nowMs),
							wrap
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				return yield* statusAnswer(c, merc.steamId);
			})
		)
	);

	app.post(
		"/api/renown/birthday/unwrap",
		route(
			Effect.fn("POST /api/renown/birthday/unwrap")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const merc = yield* requireMerc(c);
				yield* requireJson(c, "A parcel to unwrap must be JSON");
				const { steamId: from } = yield* decode(
					unwrapBodySchema,
					yield* jsonBody(c),
					400,
					"Invalid friend"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) => unwrapCakeSlice(db, merc.steamId, from, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				return yield* statusAnswer(c, merc.steamId);
			})
		)
	);
}
