import {
	COUNTRY_HIDDEN,
	isCountryCode,
	myCountryAnswer,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { isNationScope, readNations } from "../country-boards-store";
import {
	readMyCountry,
	refreshSteamCountries,
	writeMyCountry,
} from "../country-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	requireSession,
	route,
} from "../http";
import { orDefault } from "../lib/or-default";
import { Database } from "../services/database";
import { sharedRead } from "../shared-read";
import { readSteamCountries } from "../steam-friends";
import { findSteamIdForUser } from "../store";

// Leaderboards by country (rules in `@renown/game-data` country-boards.ts):
// the Nations board of any board, and the signed-in merc's own country
// setting. The country filter itself is a `country=` on each board's route.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
};

const UNAVAILABLE = "Your country setting is not available right now";

const slug = (max: number) =>
	z.string().regex(new RegExp(`^[a-z0-9_-]{1,${max}}$`));

const nationsQuerySchema = z
	.object({
		category: slug(16).optional(),
		map: z
			.string()
			.regex(/^[a-z0-9_]{1,64}$/)
			.optional(),
		mission: slug(64).optional(),
		mode: z.enum(["rift", "expedition", "aot"]).optional(),
		period: z
			.string()
			.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)
			.optional(),
		scope: z.string().refine(isNationScope).default("career"),
		track: slug(16).optional(),
		// Level boards: the class or the weapon.
		class: z
			.string()
			.regex(/^[a-z]{1,16}$/)
			.optional(),
		weapon: z
			.string()
			.regex(/^[a-z0-9-]{1,64}$/)
			.optional(),
	})
	.strict();

const settingSchema = z
	.object({
		setting: z.union([
			z.literal(COUNTRY_HIDDEN),
			z.string().refine(isCountryCode),
			z.null(),
		]),
	})
	.strict();

const QUERY_KEYS = [
	"category",
	"class",
	"map",
	"mission",
	"mode",
	"period",
	"scope",
	"track",
	"weapon",
] as const;

/** One Nations board reads every merc on it, so requests share the read. */
const readSharedNations = sharedRead(
	({ scope, ...query }: z.infer<typeof nationsQuerySchema>) =>
		readNations(scope, query)
);

export function registerCountryBoardRoutes(app: Hono<AppEnv>): void {
	// Countries ranked on one board: the sum of each country's ten best mercs.
	app.get(
		"/api/renown/leaderboards/countries",
		route(
			Effect.fn("GET /api/renown/leaderboards/countries")(function* (c) {
				const raw: Record<string, string> = {};
				for (const key of QUERY_KEYS) {
					const value = c.req.query(key);
					if (value !== undefined && value !== "") {
						raw[key] = value;
					}
				}
				const query = yield* decode(
					nationsQuerySchema,
					raw,
					400,
					"Invalid leaderboard query"
				);
				return c.json(yield* readSharedNations(query), 200, PUBLIC);
			})
		)
	);

	// The signed-in merc's own country: what they picked, what Steam says.
	app.get(
		"/api/renown/me/country",
		route(
			Effect.fn("GET /api/renown/me/country")(function* (c) {
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return c.json(myCountryAnswer(null), 200, PRIVATE);
				}
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				// Their Steam profile country, at most once a day. A failure
				// keeps what is known.
				yield* database
					.run((db) =>
						refreshSteamCountries(db, [steamId], now, readSteamCountries)
					)
					.pipe(orDefault(() => 0));
				const answer = yield* database
					.run((db) => readMyCountry(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	// Picks a country, hides it ("hidden"), or goes back to Steam's (null).
	app.put(
		"/api/renown/me/country",
		route(
			Effect.fn("PUT /api/renown/me/country")(function* (c) {
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "Country setting must be JSON");
				const body = yield* decode(
					settingSchema,
					yield* jsonBody(c),
					400,
					"Pick a country, hidden, or null"
				);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return yield* refuse(409, "Steam account required", PRIVATE);
				}
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) => writeMyCountry(db, steamId, body.setting, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);
}
