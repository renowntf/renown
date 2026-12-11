import { env } from "@renown/env/server";
import { cardRequestOf, loadCard } from "discord/card-load";
import {
	type Interaction,
	InteractionType,
	ResponseType,
} from "discord/discord-api";
import { handleInteraction } from "discord/handlers";
import { refusal, UNAVAILABLE } from "discord/reply";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { discordData } from "../discord/data";
import { discordPublicKey, verifyDiscordRequest } from "../discord/signature";
import { type AppEnv, refuse, route } from "../http";
import { seasonBoardNumber } from "../leaderboard-store";
import { Database } from "../services/database";
import { readRenownConfig } from "../store";

// The Renown Discord app's interactions endpoint. Discord posts every slash
// command here, signed with the app's Ed25519 key; a request that does not
// verify is refused before its body is even parsed. The route is off (404)
// until the app's id and public key are set (discord-go-live steps in
// docs/internal/discord-bot.md). Beside it, the words of the bot's picture
// cards, which the site draws and Discord loads.

export const DISCORD_INTERACTIONS_PATH = "/api/discord/interactions";

/** The words of one answer's picture, which the site draws
 *  (apps/web/src/app/discord/card): public data only, by ids. */
export const DISCORD_CARD_PATH = "/api/discord/card";

/** Discord's own requests are small; this is well above any of them. */
export const DISCORD_INTERACTION_MAX_BYTES = 65_536;

/** Where the bot's in-process reads of this API's public routes go. */
const SELF = "http://renown.internal";
const NO_STORE = { "Cache-Control": "no-store" };

const interactionSchema = z.looseObject({
	application_id: z.string(),
	id: z.string(),
	type: z.number().int(),
});

/** The bot's data port over this API, or null without the config. */
const botData = Effect.fn("discord bot data")(function* (
	app: Hono<AppEnv>,
	now: number
) {
	const database = yield* Database;
	const config = yield* readRenownConfig.pipe(Effect.orElseSucceed(() => null));
	if (!config) {
		return null;
	}
	return discordData({
		api: async (path) => {
			const response = await app.request(new URL(path, SELF).href);
			return {
				body: await response.json().catch(() => null),
				status: response.status,
			};
		},
		linkSecret: env.BETTER_AUTH_SECRET,
		now: () => Date.now(),
		run: (query) => Effect.runPromise(database.run(query)),
		seasonNumber: seasonBoardNumber(config, new Date(now)),
		siteUrl: env.RENOWN_WEB_URL,
		steamApiKey: env.STEAM_API_KEY,
	});
});

/** The app's public key while the bot is on, else null. */
export function discordAppKey() {
	return env.DISCORD_APPLICATION_ID && env.DISCORD_PUBLIC_KEY
		? discordPublicKey(env.DISCORD_PUBLIC_KEY)
		: null;
}

export function registerDiscordInteractionRoutes(app: Hono<AppEnv>): void {
	app.post(
		DISCORD_INTERACTIONS_PATH,
		route(
			Effect.fn("POST /api/discord/interactions")(function* (c) {
				const key = discordAppKey();
				if (!key) {
					return yield* refuse(404, "Not found");
				}
				const body = yield* Effect.promise(() => c.req.text());
				const now = yield* Clock.currentTimeMillis;
				const signed = verifyDiscordRequest(
					key,
					{
						body,
						signature: c.req.header("x-signature-ed25519"),
						timestamp: c.req.header("x-signature-timestamp"),
					},
					now
				);
				if (!signed) {
					return yield* refuse(401, "Invalid request signature");
				}
				let parsed: unknown = null;
				try {
					parsed = JSON.parse(body);
				} catch {
					parsed = null;
				}
				const checked = interactionSchema.safeParse(parsed);
				if (
					!checked.success ||
					checked.data.application_id !== env.DISCORD_APPLICATION_ID
				) {
					return yield* refuse(400, "Invalid interaction");
				}
				if (checked.data.type === InteractionType.Ping) {
					// Discord's endpoint check: answered without the database.
					return c.json({ type: ResponseType.Pong }, 200, NO_STORE);
				}
				const data = yield* botData(app, now);
				if (!data) {
					// Discord shows this to the caller; a 5xx would read as a broken app.
					return c.json(refusal(UNAVAILABLE), 200, NO_STORE);
				}
				const answer = yield* Effect.promise(() =>
					handleInteraction(checked.data as unknown as Interaction, {
						data,
						siteUrl: env.RENOWN_WEB_URL,
					})
				);
				return c.json(answer, 200, NO_STORE);
			})
		)
	);

	app.get(
		DISCORD_CARD_PATH,
		route(
			Effect.fn("GET /api/discord/card")(function* (c) {
				const request = cardRequestOf(new URL(c.req.url).searchParams);
				if (!request) {
					return yield* refuse(404, "No such card");
				}
				const now = yield* Clock.currentTimeMillis;
				const data = yield* botData(app, now);
				if (!data) {
					return yield* refuse(503, "Renown could not answer right now");
				}
				const card = yield* Effect.promise(() =>
					loadCard(data, request).catch(() => null)
				);
				if (!card) {
					return yield* refuse(404, "No such card");
				}
				return c.json(card, 200, { "Cache-Control": "public, max-age=300" });
			})
		)
	);
}
