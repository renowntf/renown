import { linkableProviders } from "@renown/auth/lib/social-links";
import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import type { GithubReader } from "../github/contributors";
import {
	readMercLinks,
	settleLinks,
	unlinkProvider,
} from "../github/account-links-store";
import {
	type AppContext,
	type AppEnv,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../steam-account";
import { discordAppKey } from "./discord-interactions";
import { requireOwnSite } from "./queue";

// The account page's linked accounts: GitHub and Discord on an account with
// Steam. Reading them first keeps what a link that just came back made
// (github/account-links-store.ts settleLinks). Linking itself runs in Better
// Auth (/api/auth/link-social); unlinking runs here, because the links are
// kept by Steam ID with the merc's other records.

export const ACCOUNT_LINKS_PATH = "/api/renown/account/links";

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Linked accounts are not available right now";
const SITE_ONLY = "Linked accounts take requests from Renown only";
export const NO_STEAM_TO_UNLINK = "Connect Steam to manage linked accounts";

/** GitHub and Discord, read with the global fetch at call time. */
export function linkReader(): GithubReader {
	return {
		fetch: (url, init) => fetch(url, init),
		...(env.GITHUB_TOKEN ? { token: env.GITHUB_TOKEN } : {}),
	};
}

const steamOf = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* findSteamIdForUser(session.user.id);
	return { steamId: steamId ?? null, userId: session.user.id };
});

export function registerAccountLinkRoutes(app: Hono<AppEnv>): void {
	app.get(
		ACCOUNT_LINKS_PATH,
		route(
			Effect.fn("GET /api/renown/account/links")(function* (c) {
				const database = yield* Database;
				const { steamId, userId } = yield* steamOf(c);
				const now = yield* Clock.currentTimeMillis;
				const links = steamId
					? yield* database
							.run(async (db) => {
								// A link that did not settle now stays linked in Better
								// Auth and is kept on the next read or the next sync.
								await settleLinks(db, { steamId, userId }, linkReader(), now).catch(
									() => 0
								);
								return await readMercLinks(db, steamId);
							})
							.pipe(orUnavailable(UNAVAILABLE))
					: { discord: null, github: null };
				return c.json(
					{
						discord: links.discord,
						// Linking Discord from the bot: /link in Renown's Discord.
						discordBot: !!discordAppKey(),
						github: links.github,
						// Which providers the Link buttons may start (OAuth).
						linkable: linkableProviders(env),
						steam: !!steamId,
					},
					200,
					PRIVATE
				);
			})
		)
	);

	app.delete(
		`${ACCOUNT_LINKS_PATH}/:provider`,
		route(
			Effect.fn("DELETE /api/renown/account/links/:provider")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const provider = c.req.param("provider");
				if (provider !== "github" && provider !== "discord") {
					return yield* refuse(404, "Not found", PRIVATE);
				}
				const { steamId, userId } = yield* steamOf(c);
				if (!steamId) {
					return yield* refuse(409, NO_STEAM_TO_UNLINK, PRIVATE);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const removed = yield* database
					.run((db) => unlinkProvider(db, provider, { steamId, userId }, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ removed }, 200, PRIVATE);
			})
		)
	);
}
