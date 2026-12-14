import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { linkCodeId } from "../discord/link-code";
import {
	askLinkCode,
	discordLinkOfSteamId,
	readLinkCode,
	removeLinkOfSteamId,
	type StoredLinkCode,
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
import { syncMembersSoon } from "../link-sync";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../steam-account";
import { discordAppKey } from "./discord-interactions";
import { requireOwnSite } from "./queue";

// The site's half of /link. The bot hands the Discord user a one-time page
// (/account/discord#<code>); the code is signed by this API and names the
// Discord user Discord vouched for. On the page a signed-in account with
// Steam presses Link, from the site itself. That links nothing: it records
// which Steam account asked, and only the first account to ask on a code is
// kept. The link is made in Discord, when the Discord user who ran /link is
// shown that Steam account and says yes (apps/discord link-handlers.ts). So a
// page that reaches someone else cannot link their Steam account to that
// Discord user, and a typed SteamID never links anything.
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
export const CODE_TAKEN =
	"Another Steam account already pressed Link on this page. If that was not you, press No in Discord, then run /link again.";

/** The longest site name kept on a code and shown in Discord. */
const NAME_MAX = 64;

const codeBodySchema = z.object({ code: z.string().max(64) }).strict();

const requireBotOn = Effect.fnUntraced(function* () {
	if (!discordAppKey()) {
		return yield* refuse(404, "Not found", PRIVATE);
	}
});

/**
 * The signed-in account's Steam ID and site name, or 401 for a guest and 409
 * without Steam.
 */
const requireSteam = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* findSteamIdForUser(session.user.id).pipe(
		orUnavailable(UNAVAILABLE)
	);
	if (!steamId) {
		return yield* refuse(409, NO_STEAM, PRIVATE);
	}
	const name =
		String(session.user.name ?? "")
			.trim()
			.slice(0, NAME_MAX) || "Steam account";
	return { name, steamId };
});

/** A write from the site by a merc with Steam, and the stored id of its code. */
const requireConfirm = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireBotOn();
	yield* requireOwnSite(c, SITE_ONLY);
	const { name, steamId } = yield* requireSteam(c);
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
	return { id, name, steamId };
});

/** The Discord account a code belongs to, as the page shows it. */
function offerOf(code: StoredLinkCode, replaces: string | null) {
	return {
		// True once this Steam account pressed Link: the page then waits for
		// the Discord user's answer.
		askedByYou: Boolean(code.askedBy),
		discordHandle: code.discordHandle ?? null,
		discordName: code.discordName,
		expiresAt: code.expiresAt.toISOString(),
		// The Discord user this Steam account is linked to now, when linking
		// moves it to another.
		replaces,
	};
}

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
				// Once a Steam account pressed Link, the page is that account's.
				const askedBy = state.code.askedBy ?? null;
				if (askedBy !== null && askedBy !== steamId) {
					return yield* refuse(410, CODE_TAKEN, PRIVATE);
				}
				return c.json(
					offerOf(
						state.code,
						current && current._id !== state.code.discordUserId
							? current.discordName
							: null
					),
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
				const { id, name, steamId } = yield* requireConfirm(c);
				const now = yield* Clock.currentTimeMillis;
				// Link pressed: this only records who asked. The Discord user
				// makes the link, in Discord.
				const [asked, current] = yield* database
					.run((db) =>
						Promise.all([
							askLinkCode(db, id, { name, steamId }, now),
							discordLinkOfSteamId(db, steamId),
						])
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (asked.kind !== "asked") {
					return yield* refuse(
						410,
						asked.kind === "taken" ? CODE_TAKEN : CODE_GONE,
						PRIVATE
					);
				}
				return c.json(
					offerOf(
						asked.code,
						current && current._id !== asked.code.discordUserId
							? current.discordName
							: null
					),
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
				const { steamId } = yield* requireSteam(c);
				const link = yield* database
					.run((db) => discordLinkOfSteamId(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{
						link: link
							? {
									discordHandle: link.discordHandle ?? null,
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
				const { steamId } = yield* requireSteam(c);
				const removed = yield* database
					.run(async (db) => {
						const gone = await removeLinkOfSteamId(db, steamId);
						// The roles and title the link gave go with it.
						syncMembersSoon(db, { steamId });
						return gone;
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ removed }, 200, PRIVATE);
			})
		)
	);
}
