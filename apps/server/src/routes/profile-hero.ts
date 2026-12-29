import { cleanProfileStats, cosmeticItem } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { readWallet } from "../bar-store";
import { lookOf } from "../cosmetics-store";
import { type AppEnv, decode, orUnavailable, route } from "../http";
import { readMemberNumber } from "../member-number-store";
import { Database } from "../services/database";
import { findUserOfSteamId } from "../showcase-store";
import { findAccountNameOfSteamId } from "../steam-account";

// What every visitor sees in a profile's hero: the stats the merc picked for
// their tiles (saved with POST /api/renown/profile) and their Renown ID card.

const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};
const NO_TITLE = "Merc";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

export function registerProfileHeroRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/profile/player/:steamId",
		route(
			Effect.fn("GET /api/renown/profile/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const picks = yield* database
					.run(async (db) => {
						const userId = await findUserOfSteamId(db, steamId);
						const stored = userId
							? await db
									.collection<{ _id: string; statDisplays?: unknown }>(
										"renown_profiles"
									)
									.findOne({ _id: String(userId) })
							: null;
						return cleanProfileStats(stored?.statDisplays);
					})
					.pipe(orUnavailable("The profile stats are not available right now"));
				return c.json({ statDisplays: picks, steamId }, 200, PUBLIC);
			})
		)
	);

	// A merc without an account, or one that gets no number (a developer
	// sign-in), answers `number: null`: the site shows no card.
	app.get(
		"/api/renown/member-card/:steamId",
		route(
			Effect.fn("GET /api/renown/member-card/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const card = yield* database
					.run(async (db) => {
						const userId = await findUserOfSteamId(db, steamId);
						const member = userId
							? await readMemberNumber(
									db,
									{ steamId, userId: String(userId) },
									now
								)
							: null;
						if (!member) {
							return { number: null, steamId };
						}
						const [name, wallet] = await Promise.all([
							findAccountNameOfSteamId(db, steamId),
							readWallet(db, steamId),
						]);
						const title = lookOf(wallet).title;
						return {
							firstSignInAt: member.row.firstSignInAt.toISOString(),
							name: name ?? NO_TITLE,
							number: member.row.number,
							role: (title && cosmeticItem(title)?.name) || NO_TITLE,
							steamId,
							total: member.total,
						};
					})
					.pipe(orUnavailable("The ID card is not available right now"));
				return c.json(card, 200, PUBLIC);
			})
		)
	);
}
