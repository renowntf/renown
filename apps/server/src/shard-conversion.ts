import { SHARDS_PER_BAR, shardsToBars } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	BAR_LEDGER,
	COSMETIC_WALLETS,
	ensureWallet,
	type StoredLedgerEntry,
	type StoredWallet,
} from "./bar-store";
import { BarsNotReadyError, barsReady } from "./bars-ready";
import { insertOnce } from "./lib/mongo-once";
import { notifyDb } from "./notification-store";

// One currency (#178): the old spell balance turns into Australium bars, once
// per merc, at SHARDS_PER_BAR to 1, rounded up.
//
// The game server kept that balance in a client cookie and the API only saw
// a copy in each sync. So the plugin that spends bars sends the cookie's
// value with its first player config request (routes/game-server.ts), and
// that is the value converted. The old plugin never asks for a conversion,
// so while it runs nothing converts and nothing can be paid twice.
//
// Idempotent in two places, like a bar credit (bar-store.ts):
//   1. the ledger entry `<steamId>:shard-conversion` is inserted once and
//      holds the amount and the old balance; the first request wins;
//   2. the wallet takes the bars only in the write that sets
//      `shardConversion`, which only goes through while it is missing.
// A second run finds the marker and changes nothing. The old balance is
// never deleted: it stays in the marker, the ledger entry and the cookie.

export const SHARD_CONVERSION_KEY = "shard-conversion";
/** The most of the old balance one merc can bring, so a bug cannot pay a fortune. */
export const SHARD_CONVERSION_MAX = 1_000_000;
const STEAM_ID = /^\d{17}$/;

/** The wallet's record of the conversion; its presence is the marker. */
export interface ShardConversion {
	at: Date;
	/** Bars the wallet got. */
	bars: number;
	/** Old units per bar at the time (SHARDS_PER_BAR). */
	rate: number;
	/** The old balance, as the game server sent it. */
	shards: number;
}

export type ConvertedWallet = StoredWallet & {
	/** Missing (or null) until the one conversion. */
	shardConversion?: ShardConversion | null;
	/** Spells and imprints bought with bars: "spell:<item>", "imprint:<item>". */
	spells?: string[];
};

type ConversionEntry = StoredLedgerEntry & { shards?: number };

export interface ConversionResult {
	bars: number;
	/** True only for the call that paid. */
	fresh: boolean;
	shards: number;
}

/** The old balance as a whole number from 0 to SHARD_CONVERSION_MAX. */
export function oldBalance(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(SHARD_CONVERSION_MAX, Math.max(0, Math.floor(value)))
		: 0;
}

function recorded(marker: ShardConversion): ConversionResult {
	return { bars: marker.bars, fresh: false, shards: marker.shards };
}

/** The line the merc reads once, on the site and in their notifications. */
export function conversionLine(shards: number, bars: number): string {
	return `Your old spell balance of ${shards.toLocaleString("en-US")} is now ${bars.toLocaleString("en-US")} Australium ${bars === 1 ? "bar" : "bars"}. Spells and imprints cost bars now.`;
}

/**
 * Converts a merc's old spell balance to bars once. Null while the wallets
 * are held (bars-ready.ts) or for a Steam id that is not 17 digits: the
 * game server asks again with its next request.
 */
export async function convertSpellShards(
	db: Db,
	steamId: string,
	shards: number,
	now: Date
): Promise<ConversionResult | null> {
	if (!(STEAM_ID.test(steamId) && barsReady())) {
		return null;
	}
	try {
		return await convert(db, steamId, oldBalance(shards), now);
	} catch (error) {
		if (error instanceof BarsNotReadyError) {
			return null;
		}
		throw error;
	}
}

async function convert(
	db: Db,
	steamId: string,
	shards: number,
	now: Date
): Promise<ConversionResult | null> {
	const wallets = db.collection<ConvertedWallet>(COSMETIC_WALLETS);
	await ensureWallet(db, steamId, now);
	const before = await wallets.findOne({ _id: steamId });
	if (before?.shardConversion) {
		return recorded(before.shardConversion);
	}
	let marker: ShardConversion = {
		at: now,
		bars: shardsToBars(shards),
		rate: SHARDS_PER_BAR,
		shards,
	};
	const ledger = db.collection<ConversionEntry>(BAR_LEDGER);
	const entryId = `${steamId}:${SHARD_CONVERSION_KEY}`;
	if (marker.bars > 0) {
		await insertOnce(ledger, entryId, {
			amount: marker.bars,
			applied: false,
			at: now,
			key: SHARD_CONVERSION_KEY,
			reason: `Old spell balance of ${shards} turned into bars`,
			shards,
			steamId,
		});
		// The first request's numbers, so two at once pay the same.
		const entry = await ledger.findOne({ _id: entryId });
		if (entry && entry.amount > 0) {
			marker = {
				...marker,
				bars: entry.amount,
				shards: oldBalance(entry.shards ?? shards),
			};
		}
	}
	const paid = await wallets.updateOne(
		// null matches a wallet without the marker.
		{ _id: steamId, shardConversion: null },
		marker.bars > 0
			? {
					$addToSet: { credited: SHARD_CONVERSION_KEY },
					$inc: { bars: marker.bars, creditCount: 1 },
					$set: { shardConversion: marker, updatedAt: now },
				}
			: { $set: { shardConversion: marker, updatedAt: now } }
	);
	if (marker.bars > 0) {
		await ledger.updateOne({ _id: entryId }, { $set: { applied: true } });
	}
	if (paid.modifiedCount !== 1) {
		const after = await wallets.findOne({ _id: steamId });
		return after?.shardConversion ? recorded(after.shardConversion) : null;
	}
	if (marker.bars > 0) {
		await notifyDb(
			db,
			steamId,
			{
				body: conversionLine(marker.shards, marker.bars),
				dedupeKey: SHARD_CONVERSION_KEY,
				icon: "/assets/tf2/australium-bar.png",
				kind: "item_received",
				link: "/mann-co",
				title: "Australium bars",
			},
			now
		);
	}
	return { bars: marker.bars, fresh: true, shards: marker.shards };
}
