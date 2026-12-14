import { linkableProviders } from "@renown/auth/lib/social-links";
import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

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
import { linkReader, syncMembersSoon } from "../link-sync";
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

/** Adds the Renown app to the merc's own Discord account, so /link works
 *  in any server or DM. Only while the bot is on. */
export function discordInstallUrl(): string | null {
	if (!(env.DISCORD_APPLICATION_ID && discordAppKey())) {
		return null;
	}
	const query = new URLSearchParams({
		client_id: env.DISCORD_APPLICATION_ID,
		integration_type: "1",
		scope: "applications.commands",
	});
	return `https://discord.com/oauth2/authorize?${query}`;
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
								const kept = await settleLinks(
									db,
									{ steamId, userId },
									linkReader(),
									now
								).catch(() => 0);
								if (kept > 0) {
									syncMembersSoon(db, { steamId });
								}
								return await readMercLinks(db, steamId);
							})
							.pipe(orUnavailable(UNAVAILABLE))
					: { discord: null, github: null };
				return c.json(
					{
						discord: links.discord,
						// Linking Discord from the bot: /link, where the app is.
						discordBot: !!discordAppKey(),
						discordInstallUrl: discordInstallUrl(),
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
					.run(async (db) => {
						const gone = await unlinkProvider(
							db,
							provider,
							{ steamId, userId },
							now
						);
						// The roles the link gave go with it (discord/member-sync.ts).
						syncMembersSoon(db, { steamId });
						return gone;
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ removed }, 200, PRIVATE);
			})
		)
	);
}
