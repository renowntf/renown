import { COSMETIC_CATALOG, shownCosmeticCatalog } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { readWallet } from "../bar-store";
import { BARS_NOT_READY, BARS_RETRY_AFTER, barsReady } from "../bars-ready";
import { inGameItems, inGameWeapons } from "../cosmetics-in-game";
import {
	buyCosmetic,
	equipCosmetic,
	lookOf,
	meAnswer,
	publicLookOf,
	readCosmeticsMe,
	readLooks,
	wearCosmeticWeapon,
	wornWeaponsOf,
} from "../cosmetics-store";
import { saveCustomTitle } from "../custom-title-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { readBoardSummaries } from "../steam-friends";
import { requireSteamId } from "../steam-required";
import { readRenownConfig } from "../store";
import { seasonInForce } from "../tunables-store";
import { setWeaponSheen, weaponSheensOf } from "../weapon-sheens-store";
import { registerCosmeticsTauntRoutes } from "./cosmetics-taunts";
import { requireOwnSite } from "./queue";

// The Locker (cosmetics-store.ts, game-data cosmetics.ts). The answers are
// the shapes the site parses (apps/web/src/components/cosmetics/
// parse-cosmetics.ts in renown-redesign).
//
//   GET  /api/renown/cosmetics                  the catalog { items }
//   GET  /api/renown/cosmetics/me               bars, owned, equipped, earned titles, weapons off, weapon sheens, taunts
//   POST /api/renown/cosmetics/buy    { itemId }          bars only, never earned items
//   PUT  /api/renown/cosmetics/equip  { kind, itemId | null }
//   PUT  /api/renown/cosmetics/weapon { itemId, worn }    an owned Australium weapon, on or off
//   PUT  /api/renown/cosmetics/weapon-sheen { weapon, itemId | null }    an owned sheen on one weapon
//   PUT  /api/renown/cosmetics/title-text { text }    the merc's own words on their custom title, worn at once
//   GET  /api/renown/cosmetics/player/:steamId  { steamId, equipped, inGame, picture, weapons }
//   GET  /api/renown/cosmetics/players?ids=a,b  { pictures: { [steamId]: url }, players: { [steamId]: equipped } }
//
// A look is only items the merc owns (or free ones). `inGame` is the hat as a
// TF2 item (cosmetics-in-game.ts); no plugin puts it on the merc yet.
// `weapons` is what the game server puts on their weapons: the equipped
// killstreak sheen, the sheens picked for single weapons and the Australium
// weapons owned and not taken off (plugin weapon_looks.inc). The site ignores
// both. Buy, equip, weapon, weapon-sheen and title-text answer the whole `me`
// answer, or 503 while the bar wallets are held for the bars migration
// (bars-ready.ts).

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};
const CATALOG = {
	"Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
};
const UNAVAILABLE = "The Locker is not available right now";
const SITE_ONLY = "The Locker takes changes from Renown only";
const STEAM_ID = /^\d{17}$/;
/** Ids one players request answers; the site asks for up to 100. */
const PLAYERS_MAX = 100;

/**
 * The public Steam pictures of these mercs (Steam's cached summaries), so
 * boards, run reports and merc pages show a face. A Steam that cannot be
 * asked leaves them out: the cards fall back to the class emblem.
 */
const steamPictures = (steamIds: readonly string[], now: number) =>
	Effect.tryPromise(() => readBoardSummaries(steamIds, now)).pipe(
		Effect.map((summaries) => {
			const pictures: Record<string, string> = {};
			for (const [steamId, summary] of summaries) {
				if (summary.image) {
					pictures[steamId] = summary.image;
				}
			}
			return pictures;
		}),
		Effect.orElseSucceed((): Record<string, string> => ({}))
	);

const buySchema = z.object({ itemId: z.string().min(1).max(200) });
const equipSchema = z.object({
	itemId: z.string().max(200).nullable().optional(),
	kind: z.string().min(1).max(40),
});
const weaponSchema = z.object({
	itemId: z.string().min(1).max(200),
	worn: z.boolean(),
});
const weaponSheenSchema = z.object({
	itemId: z.string().min(1).max(200).nullable(),
	weapon: z.string().min(1).max(100),
});
const titleTextSchema = z.object({ text: z.string().max(200) });

export function registerCosmeticsRoutes(app: Hono<AppEnv>): void {
	registerCosmeticsTauntRoutes(app);
	app.get(
		"/api/renown/cosmetics",
		route(
			Effect.fn("GET /api/renown/cosmetics")(function* (c) {
				// The season's premiumColumn switch: no premium column item while
				// Renown Plus is not on sale (game-data pass-rewards.ts).
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const items = shownCosmeticCatalog(
					COSMETIC_CATALOG,
					seasonInForce(config, now)
				);
				return c.json({ items }, 200, CATALOG);
			})
		)
	);

	app.get(
		"/api/renown/cosmetics/me",
		route(
			Effect.fn("GET /api/renown/cosmetics/me")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* requireSteamId(
					session.user.id,
					"locker",
					PRIVATE
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const me = yield* database
					.run((db) => readCosmeticsMe(db, steamId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(me, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/cosmetics/buy",
		route(
			Effect.fn("POST /api/renown/cosmetics/buy")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const session = yield* requireSession(c, PRIVATE);
				const { itemId } = yield* decode(
					buySchema,
					yield* jsonBody(c),
					404,
					"No such item"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"locker",
					PRIVATE
				);
				// The bars migration has not passed yet (bars-ready.ts).
				if (!barsReady()) {
					return yield* refuse(503, BARS_NOT_READY, {
						...PRIVATE,
						...BARS_RETRY_AFTER,
					});
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) => buyCosmetic(db, steamId, itemId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				const wallet = yield* database
					.run((db) => readWallet(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(meAnswer(steamId, wallet), 200, PRIVATE);
			})
		)
	);

	app.put(
		"/api/renown/cosmetics/equip",
		route(
			Effect.fn("PUT /api/renown/cosmetics/equip")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const session = yield* requireSession(c, PRIVATE);
				const { itemId, kind } = yield* decode(
					equipSchema,
					yield* jsonBody(c),
					400,
					"No such slot"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"locker",
					PRIVATE
				);
				// The bars migration has not passed yet (bars-ready.ts).
				if (!barsReady()) {
					return yield* refuse(503, BARS_NOT_READY, {
						...PRIVATE,
						...BARS_RETRY_AFTER,
					});
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) => equipCosmetic(db, steamId, kind, itemId ?? null, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				const wallet = yield* database
					.run((db) => readWallet(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(meAnswer(steamId, wallet), 200, PRIVATE);
			})
		)
	);

	app.put(
		"/api/renown/cosmetics/weapon",
		route(
			Effect.fn("PUT /api/renown/cosmetics/weapon")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const session = yield* requireSession(c, PRIVATE);
				const { itemId, worn } = yield* decode(
					weaponSchema,
					yield* jsonBody(c),
					400,
					"No such weapon"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"locker",
					PRIVATE
				);
				// The bars migration has not passed yet (bars-ready.ts).
				if (!barsReady()) {
					return yield* refuse(503, BARS_NOT_READY, {
						...PRIVATE,
						...BARS_RETRY_AFTER,
					});
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) => wearCosmeticWeapon(db, steamId, itemId, worn, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				const wallet = yield* database
					.run((db) => readWallet(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(meAnswer(steamId, wallet), 200, PRIVATE);
			})
		)
	);

	app.put(
		"/api/renown/cosmetics/weapon-sheen",
		route(
			Effect.fn("PUT /api/renown/cosmetics/weapon-sheen")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const session = yield* requireSession(c, PRIVATE);
				const { itemId, weapon } = yield* decode(
					weaponSheenSchema,
					yield* jsonBody(c),
					400,
					"No such weapon"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"locker",
					PRIVATE
				);
				// The bars migration has not passed yet (bars-ready.ts).
				if (!barsReady()) {
					return yield* refuse(503, BARS_NOT_READY, {
						...PRIVATE,
						...BARS_RETRY_AFTER,
					});
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) => setWeaponSheen(db, steamId, weapon, itemId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				const wallet = yield* database
					.run((db) => readWallet(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(meAnswer(steamId, wallet), 200, PRIVATE);
			})
		)
	);

	app.put(
		"/api/renown/cosmetics/title-text",
		route(
			Effect.fn("PUT /api/renown/cosmetics/title-text")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const session = yield* requireSession(c, PRIVATE);
				const { text } = yield* decode(
					titleTextSchema,
					yield* jsonBody(c),
					400,
					"Write your title first"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"locker",
					PRIVATE
				);
				// The bars migration has not passed yet (bars-ready.ts).
				if (!barsReady()) {
					return yield* refuse(503, BARS_NOT_READY, {
						...PRIVATE,
						...BARS_RETRY_AFTER,
					});
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) => saveCustomTitle(db, steamId, text, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				const wallet = yield* database
					.run((db) => readWallet(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(meAnswer(steamId, wallet), 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/cosmetics/player/:steamId",
		route(
			Effect.fn("GET /api/renown/cosmetics/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = c.req.param("steamId") ?? "";
				if (!STEAM_ID.test(steamId)) {
					return yield* refuse(404, "No such merc", PUBLIC);
				}
				const wallet = yield* database
					.run((db) => readWallet(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				const equipped = lookOf(wallet);
				const pictures = yield* steamPictures(
					[steamId],
					yield* Clock.currentTimeMillis
				);
				return c.json(
					{
						equipped: publicLookOf(wallet),
						inGame: inGameItems(equipped),
						picture: pictures[steamId] ?? null,
						steamId,
						weapons: inGameWeapons(
							equipped,
							wornWeaponsOf(wallet),
							weaponSheensOf(wallet)
						),
					},
					200,
					PUBLIC
				);
			})
		)
	);

	app.get(
		"/api/renown/cosmetics/players",
		route(
			Effect.fn("GET /api/renown/cosmetics/players")(function* (c) {
				const database = yield* Database;
				const ids = [
					...new Set(
						(c.req.query("ids") ?? "")
							.split(",")
							.map((id) => id.trim())
							.filter((id) => STEAM_ID.test(id))
					),
				].slice(0, PLAYERS_MAX);
				const players = yield* database
					.run((db) => readLooks(db, ids))
					.pipe(orUnavailable(UNAVAILABLE));
				const pictures = yield* steamPictures(
					ids,
					yield* Clock.currentTimeMillis
				);
				return c.json({ pictures, players }, 200, PUBLIC);
			})
		)
	);
}
