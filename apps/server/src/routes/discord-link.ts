import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { linkCodeId } from "../discord/link-code";
import {
	discordLinkOfSteamId,
	readLinkCode,
	removeLinkOfSteamId,
	saveDiscordLink,
	takeLinkCode,
} from "../discord/link-store";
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
import { findSteamIdForUser } from "../steam-account";
import { discordAppKey } from "./discord-interactions";
import { requireOwnSite } from "./queue";

// The site's half of /link. The bot hands the Discord user a one-time page
// (/account/discord#<code>); the code is signed by this API and names the
// Discord user Discord vouched for. Only a signed-in account with Steam can
// confirm it, from the site itself, and the code links once, within its ten
// minutes. So a link always pairs a Discord user who ran /link with the Steam
// account that pressed Link; a typed SteamID never links anything.
// Every route here is off (404) while the bot is.

export const DISCORD_LINK_PATH = "/api/renown/discord/link";

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const SITE_ONLY = "Discord linking takes requests from Renown only";
const UNAVAILABLE = "Discord linking is not available right now";
export const NO_STEAM = "Sign in with Steam to link your Discord account";
export const INVALID_CODE =
	"This link is not valid. Run /link in Discord again.";
export const CODE_GONE =
	"This link was already used or has ended. Run /link in Discord again.";

const codeBodySchema = z.object({ code: z.string().max(64) }).strict();

const requireBotOn = Effect.fnUntraced(function* () {
	if (!discordAppKey()) {
		return yield* refuse(404, "Not found", PRIVATE);
	}
});

/** The signed-in account's Steam ID, or 401 for a guest and 409 without Steam. */
const requireSteam = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* findSteamIdForUser(session.user.id).pipe(
		orUnavailable(UNAVAILABLE)
	);
	if (!steamId) {
		return yield* refuse(409, NO_STEAM, PRIVATE);
	}
	return steamId;
});

/** A write from the site by a merc with Steam, and the stored id of its code. */
const requireConfirm = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireBotOn();
	yield* requireOwnSite(c, SITE_ONLY);
	const steamId = yield* requireSteam(c);
	yield* requireJson(c, "The link request must be JSON");
	const { code } = yield* decode(
		codeBodySchema,
		yield* jsonBody(c),
		400,
		INVALID_CODE
	);
	const id = linkCodeId(env.BETTER_AUTH_SECRET, code);
	if (!id) {
		return yield* refuse(400, INVALID_CODE, PRIVATE);
	}
	return { id, steamId };
});

export function registerDiscordLinkRoutes(app: Hono<AppEnv>): void {
	app.post(
		`${DISCORD_LINK_PATH}/preview`,
		route(
			Effect.fn("POST /api/renown/discord/link/preview")(function* (c) {
				const database = yield* Database;
				const { id, steamId } = yield* requireConfirm(c);
				const now = yield* Clock.currentTimeMillis;
				const [state, current] = yield* database
					.run((db) =>
						Promise.all([
							readLinkCode(db, id, now),
							discordLinkOfSteamId(db, steamId),
						])
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (state.kind === "gone") {
					return yield* refuse(410, CODE_GONE, PRIVATE);
				}
				return c.json(
					{
						discordName: state.code.discordName,
						expiresAt: state.code.expiresAt.toISOString(),
						// The Discord user this Steam account is linked to now, when
						// confirming moves it to another.
						replaces:
							current && current._id !== state.code.discordUserId
								? current.discordName
								: null,
					},
					200,
					PRIVATE
				);
			})
		)
	);

	app.post(
		DISCORD_LINK_PATH,
		route(
			Effect.fn("POST /api/renown/discord/link")(function* (c) {
				const database = yield* Database;
				const { id, steamId } = yield* requireConfirm(c);
				const now = yield* Clock.currentTimeMillis;
				const linked = yield* database
					.run(async (db) => {
						// One atomic take: a code links once, even when two confirms race.
						const taken = await takeLinkCode(db, id, steamId, now);
						if (taken) {
							await saveDiscordLink(db, taken, steamId, now);
						}
						return taken;
					})
					.pipe(orUnavailable(UNAVAILABLE));
				if (!linked) {
					return yield* refuse(410, CODE_GONE, PRIVATE);
				}
				return c.json(
					{
						link: {
							discordName: linked.discordName,
							linkedAt: new Date(now).toISOString(),
						},
					},
					200,
					PRIVATE
				);
			})
		)
	);

	app.get(
		DISCORD_LINK_PATH,
		route(
			Effect.fn("GET /api/renown/discord/link")(function* (c) {
				const database = yield* Database;
				yield* requireBotOn();
				const steamId = yield* requireSteam(c);
				const link = yield* database
					.run((db) => discordLinkOfSteamId(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{
						link: link
							? {
									discordName: link.discordName,
									linkedAt: link.linkedAt.toISOString(),
								}
							: null,
					},
					200,
					PRIVATE
				);
			})
		)
	);

	app.delete(
		DISCORD_LINK_PATH,
		route(
			Effect.fn("DELETE /api/renown/discord/link")(function* (c) {
				const database = yield* Database;
				yield* requireBotOn();
				yield* requireOwnSite(c, SITE_ONLY);
				const steamId = yield* requireSteam(c);
				const removed = yield* database
					.run((db) => removeLinkOfSteamId(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ removed }, 200, PRIVATE);
			})
		)
	);
}
