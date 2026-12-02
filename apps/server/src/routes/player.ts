import { env } from "@renown/env/server";
import { DEFAULT_PROFILE, SPELL_SHOP_ITEMS } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";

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
import { findLatestServerProgress, findSteamIdForUser } from "../store";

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
					const stored = yield* database.run((db) =>
						db
							.collection<{
								_id: string;
								badges?: string[];
								ownedSpellItems?: string[];
								spellShards?: number;
								statDisplays?: string[];
							}>("renown_profiles")
							.findOne({ _id: session.user.id })
					);
					const steamId = yield* findSteamIdForUser(session.user.id);
					const latest = steamId
						? yield* findLatestServerProgress(steamId)
						: undefined;
					const loadout = steamId
						? yield* database.run((db) =>
								db
									.collection<StoredSpellLoadout>("renown_spell_loadouts")
									.findOne({ _id: steamId })
							)
						: undefined;
					return c.json({
						...DEFAULT_PROFILE,
						...inventoryFromProgress(latest),
						badges: stored?.badges ?? DEFAULT_PROFILE.badges,
						displayName,
						ownedSpellItems:
							loadout?.ownedSpellItems ??
							stored?.ownedSpellItems ??
							DEFAULT_PROFILE.ownedSpellItems,
						spellShards:
							loadout?.spellShards ??
							stored?.spellShards ??
							latest?.xp?.spellShards ??
							DEFAULT_PROFILE.spellShards,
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
					const latest = yield* findLatestServerProgress(steamId);
					const syncedBalance = latest?.xp?.spellShards;
					if (typeof syncedBalance !== "number") {
						return yield* refuse(
							409,
							"Play a Renown round before spending Spell Shards"
						);
					}

					// Web purchases are off by default (see the note on
					// RENOWN_WEB_SPELL_PURCHASES). The answer is the one this
					// endpoint has always given in production.
					if (env.RENOWN_WEB_SPELL_PURCHASES !== "on") {
						return yield* refuse(503, "Could not persist spell imprint");
					}

					// The first purchase copies the balance the game server last
					// reported. After that the stored loadout is the ledger. The
					// Steam ID is the document `_id`, which MongoDB always keeps
					// unique, so the collection needs no index of its own.
					yield* database.run((db) =>
						db
							.collection<StoredSpellLoadout>("renown_spell_loadouts")
							.updateOne(
								{ _id: steamId },
								{
									$setOnInsert: {
										ownedSpellItems: [],
										spellShards: syncedBalance,
										updatedAt: new Date(),
										weaponSpells: {
											melee: null,
											primary: null,
											secondary: null,
										},
									},
								},
								{ upsert: true }
							)
					);
					// One conditional update spends the shards, so two requests at
					// once cannot both buy with the same balance.
					const result = yield* database.run((db) =>
						db
							.collection<StoredSpellLoadout>("renown_spell_loadouts")
							.updateOne(
								{
									_id: steamId,
									ownedSpellItems: { $ne: item.id },
									spellShards: { $gte: item.costSpellShards },
								},
								{
									$addToSet: { ownedSpellItems: item.id },
									$inc: { spellShards: -item.costSpellShards },
									$set: {
										[`weaponSpells.${purchase.slot}`]: item.attributeName,
										updatedAt: new Date(),
									},
								}
							)
					);
					if (result.matchedCount !== 1) {
						return yield* refuse(
							409,
							"Spell Shards are insufficient or the imprint is already owned"
						);
					}
					const updated = yield* database.run((db) =>
						db
							.collection<StoredSpellLoadout>("renown_spell_loadouts")
							.findOne({ _id: steamId })
					);
					return c.json(
						{
							itemId: item.id,
							ownedSpellItems: updated?.ownedSpellItems ?? [],
							saved: true,
							slot: purchase.slot,
							spellShards: updated?.spellShards ?? 0,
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
				const allowedStats = new Set<string>(
					DEFAULT_PROFILE.statDisplays
						.filter((display) => display.unlocked)
						.map((display) => display.key)
				);
				const allowedBadges = new Set(DEFAULT_PROFILE.badges);
				if (
					layout.statDisplays.some((key) => !allowedStats.has(key)) ||
					layout.badges.some((badge) => !allowedBadges.has(badge))
				) {
					return yield* refuse(
						400,
						"Profile contains a locked display or unknown badge"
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
										badges: layout.badges,
										statDisplays: layout.statDisplays,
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
}
