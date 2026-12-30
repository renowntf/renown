import {
	barEarningsWith,
	effectiveTunables,
	SPELL_SHOP_ITEMS,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Db } from "mongodb";

import { type BarDrop, barDropCredits, isBarDrop } from "../bar-drops";
import { type BarCredit, creditBarEntries, readWallet } from "../bar-store";
import { BARS_NOT_READY, BARS_RETRY_AFTER, barsReady } from "../bars-ready";
import type { StoredSpellLoadout } from "../domain";
import {
	serverBarGrantSchema,
	serverSpellPurchaseSchema,
} from "../game-server-schemas";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import {
	type ConversionReport,
	type ConvertedWallet,
	convertSpellShards,
} from "../shard-conversion";
import {
	spellShopItem,
	spendBarsOnSpell,
	walletSpellItems,
} from "../spell-bars";
import { readRenownConfig } from "../store";
import { seasonInForce } from "../tunables-store";
import { refuseWorkshopReport } from "../workshop-run-guard";
import { NO_STORE } from "./game-server-shared";

// The game server and Australium bars (#178). Bars live only in the API
// wallet, so the plugin buys spells and imprints and pays level-ups, Cursed
// crystals and bars found in a match (bar-drops.ts) here. An older plugin
// never calls these and spends nothing here; an older API answers 404 and
// the new plugin spends nothing.

export const SERVER_SPELL_PURCHASE_PATH =
	"/api/renown/spell-shop/server-purchase";
export const SERVER_BAR_GRANT_PATH = "/api/renown/bars/server-grant";

/** What GET /api/renown/player-config answers a plugin that spends bars. */
export interface PlayerBarsConfig {
	/** This API pays gold bars and bundles: the plugin drops none without it,
	 *  as an older API refuses them. */
	barDrops: true;
	/** Null while the wallets are held (bars-ready.ts): keep the last one. */
	bars: number | null;
	conversion: { bars: number; shards: number } | null;
	/** Imprints owned: in the wallet, or on an older site record. */
	ownedSpellItems: string[];
	/** Spells bought in !spells. */
	ownedSpells: string[];
	weaponSpells: {
		melee: string | null;
		primary: string | null;
		secondary: string | null;
	};
}

/**
 * A merc's bars and spells for the game server, converting their old spell
 * balance first when it has not been (shard-conversion.ts).
 */
export async function playerBarsConfig(
	db: Db,
	steamId: string,
	report: ConversionReport,
	now: Date
): Promise<PlayerBarsConfig> {
	await convertSpellShards(db, steamId, report, now);
	const wallet = (await readWallet(db, steamId)) as ConvertedWallet | null;
	const loadout = await db
		.collection<StoredSpellLoadout>("renown_spell_loadouts")
		.findOne({ _id: steamId });
	const known = new Set(SPELL_SHOP_ITEMS.map((item) => item.id));
	const imprints = new Set([
		...walletSpellItems(wallet, "imprint"),
		...(loadout?.ownedSpellItems ?? []).filter((id) => known.has(id)),
	]);
	const marker = wallet?.shardConversion;
	return {
		barDrops: true,
		bars: barsReady() ? Math.max(0, Math.floor(wallet?.bars ?? 0)) : null,
		conversion: marker ? { bars: marker.bars, shards: marker.shards } : null,
		ownedSpellItems: [...imprints].sort(),
		ownedSpells: walletSpellItems(wallet, "spell").sort(),
		weaponSpells: {
			melee: loadout?.weaponSpells?.melee ?? null,
			primary: loadout?.weaponSpells?.primary ?? null,
			secondary: loadout?.weaponSpells?.secondary ?? null,
		},
	};
}

/** The keyed credits of a grant report; the API sets every amount. Bar drops
 *  are counted against their caps first (barDropCredits). */
export function serverGrantCredits(
	report: {
		grants: readonly (
			| { kind: "career-level"; level: number }
			| { kind: "season-level"; level: number; seasonNumber?: number }
			| { id: string; kind: "chaos-crystal" }
			| BarDrop
		)[];
		serverId: string;
	},
	earnings: { careerLevel: number; chaosCrystal: number; seasonLevel: number },
	seasonNumber: number
): BarCredit[] {
	const credits: BarCredit[] = [];
	for (const grant of report.grants) {
		if (isBarDrop(grant)) {
			continue;
		}
		if (grant.kind === "chaos-crystal") {
			credits.push({
				bars: earnings.chaosCrystal,
				key: `chaos-crystal:${report.serverId}:${grant.id}`,
				reason: "Cursed robot crystal",
			});
		} else if (grant.kind === "career-level") {
			credits.push({
				bars: earnings.careerLevel,
				key: `career-rank:${grant.level}`,
				reason: `Career level ${grant.level}`,
			});
		} else {
			// A grant can wait on the game server past a season's end.
			const season = Math.min(grant.seasonNumber ?? seasonNumber, seasonNumber);
			credits.push({
				bars: earnings.seasonLevel,
				key: `season-levelup:${season}:${grant.level}`,
				reason: `Season ${season}, level ${grant.level}`,
			});
		}
	}
	return credits.filter((credit) => credit.bars > 0);
}

export function registerGameServerBarRoutes(app: Hono<AppEnv>): void {
	app.post(
		SERVER_SPELL_PURCHASE_PATH,
		route(
			Effect.fn(`POST ${SERVER_SPELL_PURCHASE_PATH}`)(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Spell purchase endpoint is not configured"
				);
				yield* requireJson(c, "Spell purchase must be JSON");
				const purchase = yield* decode(
					serverSpellPurchaseSchema,
					yield* jsonBody(c),
					400,
					"Invalid spell purchase"
				);
				if (!gameServers.isKnown(purchase.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				const item = spellShopItem(purchase.itemId, purchase.kind);
				if (!item) {
					return yield* refuse(400, "Invalid spell item");
				}
				if (!barsReady()) {
					return yield* refuse(503, BARS_NOT_READY, {
						...NO_STORE,
						...BARS_RETRY_AFTER,
					});
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const spend = yield* database
					.run((db) =>
						spendBarsOnSpell(db, purchase.steamId, item, purchase.kind, now)
					)
					.pipe(orUnavailable("Could not spend Australium bars"));
				if (spend.refused === "poor") {
					return c.json(
						{
							bars: spend.bars,
							error: "Not enough Australium bars",
							reason: "poor",
						},
						409,
						NO_STORE
					);
				}
				return c.json(
					{ bars: spend.bars, charged: spend.charged, owned: true },
					200,
					NO_STORE
				);
			})
		)
	);

	app.post(
		SERVER_BAR_GRANT_PATH,
		route(
			Effect.fn(`POST ${SERVER_BAR_GRANT_PATH}`)(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Bar grant endpoint is not configured"
				);
				yield* requireJson(c, "Bar grant must be JSON");
				const report = yield* decode(
					serverBarGrantSchema,
					yield* jsonBody(c),
					400,
					"Invalid bar grant"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				yield* refuseWorkshopReport(
					report.serverId,
					null,
					"Could not pay Australium bars"
				);
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const credits = serverGrantCredits(
					report,
					barEarningsWith(effectiveTunables(config)),
					seasonInForce(config, now).number
				);
				// While the wallets are held the credits wait (bar-deferred.ts)
				// and are paid when they are released.
				const answer = yield* database
					.run(async (db) => {
						const drops = await barDropCredits(
							db,
							report.steamId,
							report.serverId,
							report.grants.filter(isBarDrop),
							now
						);
						const paid = await creditBarEntries(
							db,
							report.steamId,
							[...credits, ...drops.credits],
							now
						);
						const wallet = await readWallet(db, report.steamId);
						return {
							bars: barsReady()
								? Math.max(0, Math.floor(wallet?.bars ?? 0))
								: null,
							// The cap that cut a drop, for the merc to read.
							...(drops.capped ? { dropCap: drops.capped } : {}),
							paid,
						};
					})
					.pipe(orUnavailable("Could not pay Australium bars"));
				return c.json(answer, 200, NO_STORE);
			})
		)
	);
}
