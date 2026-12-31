import { env } from "@renown/env/server";
import {
	cleanProfileStats,
	DEFAULT_PROFILE,
	SPELL_SHOP_ITEMS,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { readWallet } from "../bar-store";
import { BARS_NOT_READY, BARS_RETRY_AFTER, barsReady } from "../bars-ready";
import { inventoryFromProgress, type StoredSpellLoadout } from "../domain";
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
import { profileUpdateSchema, spellPurchaseSchema } from "../schemas";
import { Database } from "../services/database";
import type { ConvertedWallet } from "../shard-conversion";
import { spendBarsOnSpell, walletSpellItems } from "../spell-bars";
import { findLatestServerProgress, findSteamIdForUser } from "../store";
import { registerProfileHeroRoutes } from "./profile-hero";

/** Imprints a merc owns: bought with bars, or on an older site record. */
function ownedImprints(
	wallet: ConvertedWallet | null,
	listed: readonly string[] | undefined
): string[] {
	const known = new Set(SPELL_SHOP_ITEMS.map((item) => item.id));
	return [
		...new Set([
			...walletSpellItems(wallet, "imprint"),
			...(listed ?? []).filter((id) => known.has(id)),
		]),
	].sort();
}

/** What a signed-in player reads and changes about their own account. */
export function registerPlayerRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/profile",
		route(
			Effect.fn("GET /api/renown/profile")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c);
				const displayName = session.user.name || DEFAULT_PROFILE.displayName;
				return yield* Effect.gen(function* () {
					const [stored, steamId] = yield* Effect.all(
						[
							database.run((db) =>
								db
									.collection<{
										_id: string;
										badges?: string[];
										ownedSpellItems?: string[];
										statDisplays?: string[];
									}>("renown_profiles")
									.findOne({ _id: session.user.id })
							),
							findSteamIdForUser(session.user.id),
						],
						{ concurrency: "unbounded" }
					);
					const [latest, loadout, wallet] = steamId
						? yield* Effect.all(
								[
									findLatestServerProgress(steamId),
									database.run((db) =>
										db
											.collection<StoredSpellLoadout>("renown_spell_loadouts")
											.findOne({ _id: steamId })
									),
									database.run(
										(db) =>
											readWallet(db, steamId) as Promise<ConvertedWallet | null>
									),
								],
								{ concurrency: "unbounded" }
							)
						: ([undefined, undefined, null] as const);
					return c.json({
						...DEFAULT_PROFILE,
						...inventoryFromProgress(latest),
						badges: stored?.badges ?? DEFAULT_PROFILE.badges,
						displayName,
						ownedSpellItems: ownedImprints(
							wallet,
							loadout?.ownedSpellItems ?? stored?.ownedSpellItems
						),
						statDisplays: stored?.statDisplays ?? DEFAULT_PROFILE.statDisplays,
					});
				}).pipe(
					// The default profile is a truthful answer while the saved
					// layout cannot be read.
					Effect.catchTag("DatabaseError", () =>
						Effect.succeed(c.json({ ...DEFAULT_PROFILE, displayName }))
					)
				);
			})
		)
	);

	app.post(
		"/api/renown/spell-shop/purchase",
		route(
			Effect.fn("POST /api/renown/spell-shop/purchase")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c);
				yield* requireJson(c, "Spell purchase payload must be JSON");
				const purchase = yield* decode(
					spellPurchaseSchema,
					yield* jsonBody(c),
					400,
					"Invalid spell purchase"
				);
				const item = SPELL_SHOP_ITEMS.find(
					(candidate) => candidate.id === purchase.itemId
				);
				if (
					!item ||
					(item.targetSlot === "melee" && purchase.slot !== "melee")
				) {
					return yield* refuse(400, "Invalid spell item or weapon lane");
				}

				return yield* Effect.gen(function* () {
					const steamId = yield* findSteamIdForUser(session.user.id);
					if (!steamId) {
						return yield* refuse(
							409,
							"Steam account required for spell imprints"
						);
					}

					// Web purchases are off by default (see the note on
					// RENOWN_WEB_SPELL_PURCHASES). The answer is the one this
					// endpoint has always given in production.
					if (env.RENOWN_WEB_SPELL_PURCHASES !== "on") {
						return yield* refuse(503, "Could not persist spell imprint");
					}
					if (!barsReady()) {
						return yield* refuse(503, BARS_NOT_READY, BARS_RETRY_AFTER);
					}

					// Australium bars pay, from the wallet, in one conditional
					// write (spell-bars.ts). The game server marks the imprint
					// owned at its next player config; the merc puts it on a
					// weapon in !armory. Only bars: nothing here reads or
					// spends the old spell balance.
					const now = new Date(yield* Clock.currentTimeMillis);
					const spend = yield* database.run((db) =>
						spendBarsOnSpell(db, steamId, item, "imprint", now)
					);
					if (spend.refused === "poor") {
						return yield* refuse(409, "Not enough Australium bars");
					}
					if (!spend.charged) {
						return yield* refuse(409, "You already own that imprint");
					}
					const wallet = (yield* database.run((db) =>
						readWallet(db, steamId)
					)) as ConvertedWallet | null;
					const loadout = yield* database.run((db) =>
						db
							.collection<StoredSpellLoadout>("renown_spell_loadouts")
							.findOne({ _id: steamId })
					);
					return c.json(
						{
							bars: spend.bars,
							itemId: item.id,
							ownedSpellItems: ownedImprints(wallet, loadout?.ownedSpellItems),
							saved: true,
							slot: purchase.slot,
						},
						202
					);
				}).pipe(orUnavailable("Could not persist spell imprint"));
			})
		)
	);

	app.post(
		"/api/renown/profile",
		route(
			Effect.fn("POST /api/renown/profile")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c);
				const layout = yield* decode(
					profileUpdateSchema,
					yield* jsonBody(c),
					400,
					"Invalid profile layout"
				);
				const statDisplays = cleanProfileStats(layout.statDisplays);
				const allowedBadges = new Set(DEFAULT_PROFILE.badges);
				if (
					statDisplays.length !== layout.statDisplays.length ||
					layout.badges?.some((badge) => !allowedBadges.has(badge))
				) {
					return yield* refuse(
						400,
						"Profile contains an unknown or repeated stat, or an unknown badge"
					);
				}
				yield* database
					.run((db) =>
						db
							.collection<{
								_id: string;
								statDisplays: string[];
								badges: string[];
							}>("renown_profiles")
							.updateOne(
								{ _id: session.user.id },
								{
									$set: {
										...(layout.badges ? { badges: layout.badges } : {}),
										statDisplays,
										updatedAt: new Date(),
									},
								},
								{ upsert: true }
							)
					)
					.pipe(orUnavailable("Could not save profile layout"));
				return c.json({ saved: true, ...layout }, 202);
			})
		)
	);

	registerProfileHeroRoutes(app);
}
