import { Effect } from "effect";
import type { Db } from "mongodb";

import { REWARD_GRANTS, type StoredRewardGrant } from "./birthday-store";
import { insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";

// Metal: the Mann Co. Catalog's currency, counted in Scrap (3 Scrap = 1
// Reclaimed, 9 Scrap = 1 Refined). Rules in game-data cosmetics.ts and the
// docs (cosmetics-api.mdx).
//
// - `renown_cosmetics` keeps one wallet per merc, keyed by Steam id: the
//   balance in Scrap, the items owned, the equipped slots, and the keys of
//   the latest credits (so a replay cannot add twice while it is applied).
// - `renown_metal_ledger` is append-only: one entry per credit or debit,
//   keyed steamId:idempotencyKey, with the reason and the signed amount.
//   Every change to a balance has an entry, and a key is counted once.
//
// A credit is three writes, each safe to repeat:
//   1. the ledger entry is inserted once (applied: false);
//   2. the wallet adds the amount only while the key is not in `credited`,
//      and adds the key in the same write;
//   3. the ledger entry is marked applied.
// A replay that finds the entry applied stops at 1. A replay after a crash
// between 1 and 3 goes on, and 2 refuses a second add. `credited` keeps the
// newest CREDITED_KEEP keys; older ones are always marked applied already.
//
// Money rule: metal is earned in play only. No price is ever in dollars.

export const COSMETIC_WALLETS = "renown_cosmetics";
export const METAL_LEDGER = "renown_metal_ledger";

/** Scrap in one Reclaimed and one Refined. */
export const SCRAP_PER_RECLAIMED = 3;
export const SCRAP_PER_REFINED = 9;

/** Most Scrap one credit may add: 100 Refined, so a bug cannot pay a fortune. */
export const CREDIT_MAX_SCRAP = 900;
/** Credit keys the wallet keeps; it is trimmed back to half past this. */
const CREDITED_KEEP = 256;
/** Steam ids are 17 digits. */
const STEAM_ID = /^\d{17}$/;
/** An idempotency key: printable, no spaces, short. */
const LEDGER_KEY = /^[\x21-\x7e]{1,200}$/;
/** Most reward grants read for one merc. */
const GRANT_LIMIT = 5000;

export interface StoredWallet {
	/** The Steam id. */
	_id: string;
	/** Keys of the newest credits, oldest first. */
	credited: string[];
	/** Credits applied in all; trims only go through while it is unchanged. */
	creditCount: number;
	createdAt: Date;
	/** Equipped item id per slot; null or missing means empty. */
	equipped: Record<string, string | null>;
	/** Balance in Scrap, never below 0. */
	metalScrap: number;
	/** Item ids owned (bought or earned). Free items are not stored. */
	owned: string[];
	updatedAt: Date;
}

export interface StoredLedgerEntry {
	/** steamId:key */
	_id: string;
	/** Signed Scrap: positive for a credit, negative for a debit. */
	amount: number;
	applied: boolean;
	at: Date;
	/** The idempotency key, unique per merc. */
	key: string;
	/** Why, read as a line: "Wave 3 cleared", "Bought Mann Co. Cap". */
	reason: string;
	steamId: string;
}

function validDate(now: Date | undefined): Date {
	return now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
}

/** Makes the merc's wallet if there is none yet. */
export async function ensureWallet(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	await insertOnce(db.collection<StoredWallet>(COSMETIC_WALLETS), steamId, {
		createdAt: now,
		credited: [],
		creditCount: 0,
		equipped: {},
		metalScrap: 0,
		owned: [],
		updatedAt: now,
	});
}

/** The merc's wallet, or null before their first metal or item. */
export async function readWallet(
	db: Db,
	steamId: string
): Promise<StoredWallet | null> {
	const wallet = await db
		.collection<StoredWallet>(COSMETIC_WALLETS)
		.findOne({ _id: steamId });
	return wallet ?? null;
}

/** Keeps the newest credit keys only. Lost races are harmless. */
async function trimCredited(db: Db, steamId: string): Promise<void> {
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	const wallet = await wallets.findOne({ _id: steamId });
	const credited = Array.isArray(wallet?.credited) ? wallet.credited : [];
	if (!wallet || credited.length <= CREDITED_KEEP) {
		return;
	}
	await wallets.updateOne(
		{ _id: steamId, creditCount: wallet.creditCount },
		{ $set: { credited: credited.slice(-CREDITED_KEEP / 2) } }
	);
}

/**
 * Credits metal to a merc once per idempotency key. True when this call added
 * it; false for a replay, a key already counted, or input that is refused (a
 * Steam id that is not 17 digits, a non-whole or non-positive amount, more
 * than CREDIT_MAX_SCRAP, an empty or overlong key).
 *
 * Keys are per merc. Name them after the source event so a replay of the
 * same event gives the same key: "wave:<serverId>:<runId>:<wave>",
 * "contract:<contractId>:<period>", "order:<orderId>:<period>".
 *
 * This signature is shared with other features (daily orders, weekly
 * operations); keep it stable.
 */
export async function creditMetal(
	db: Db,
	steamId: string,
	scrap: number,
	reason: string,
	idempotencyKey: string,
	now?: Date
): Promise<boolean> {
	if (
		!STEAM_ID.test(steamId) ||
		!Number.isInteger(scrap) ||
		scrap <= 0 ||
		scrap > CREDIT_MAX_SCRAP ||
		!LEDGER_KEY.test(idempotencyKey)
	) {
		return false;
	}
	const at = validDate(now);
	const ledger = db.collection<StoredLedgerEntry>(METAL_LEDGER);
	const entryId = `${steamId}:${idempotencyKey}`;
	const inserted = await insertOnce(ledger, entryId, {
		amount: scrap,
		applied: false,
		at,
		key: idempotencyKey,
		reason: reason.slice(0, 200),
		steamId,
	});
	if (!inserted) {
		const entry = await ledger.findOne({ _id: entryId });
		if (!entry || entry.applied === true || entry.amount <= 0) {
			return false;
		}
	}
	await ensureWallet(db, steamId, at);
	// The amount from the ledger entry, so a replay with another amount
	// cannot change what the key is worth.
	const entry = await ledger.findOne({ _id: entryId });
	const amount = entry && entry.amount > 0 ? entry.amount : scrap;
	const added = await db.collection<StoredWallet>(COSMETIC_WALLETS).updateOne(
		{ _id: steamId, credited: { $ne: idempotencyKey } },
		{
			$addToSet: { credited: idempotencyKey },
			$inc: { creditCount: 1, metalScrap: amount },
			$set: { updatedAt: at },
		}
	);
	await ledger.updateOne({ _id: entryId }, { $set: { applied: true } });
	if (added.modifiedCount === 1) {
		await trimCredited(db, steamId);
		return true;
	}
	return false;
}

/** One credit for creditMetalEntries. */
export interface MetalCredit {
	key: string;
	reason: string;
	scrap: number;
}

/**
 * Credits many entries for one merc, each once. Keys already counted are
 * skipped with one read, so a sync that reports the same contracts again
 * costs one query. Returns the Scrap this call added.
 */
export async function creditMetalEntries(
	db: Db,
	steamId: string,
	entries: readonly MetalCredit[],
	now: Date
): Promise<number> {
	if (entries.length === 0 || !STEAM_ID.test(steamId)) {
		return 0;
	}
	const counted = await db
		.collection<StoredLedgerEntry>(METAL_LEDGER)
		.find({
			_id: { $in: entries.map((entry) => `${steamId}:${entry.key}`) },
			applied: true,
		})
		.toArray();
	const done = new Set(counted.map((entry) => entry.key));
	let added = 0;
	for (const entry of entries) {
		if (done.has(entry.key)) {
			continue;
		}
		done.add(entry.key);
		if (
			await creditMetal(db, steamId, entry.scrap, entry.reason, entry.key, now)
		) {
			added += entry.scrap;
		}
	}
	return added;
}

/** Why a spend did not go through. */
export type SpendRefusal = "owned" | "poor";

/**
 * Spends metal on one item in a single conditional write: the balance must
 * cover the price and the item must not be owned yet, so two buys at once
 * can neither spend twice nor overdraw. The debit goes in the ledger keyed
 * buy:<itemId>, an item being bought once.
 */
export async function spendMetalOnItem(
	db: Db,
	steamId: string,
	item: { id: string; name: string; scrap: number },
	now: Date
): Promise<SpendRefusal | null> {
	await ensureWallet(db, steamId, now);
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	const price = Math.max(0, Math.floor(item.scrap));
	const spent = await wallets.updateOne(
		{ _id: steamId, metalScrap: { $gte: price }, owned: { $ne: item.id } },
		{
			$addToSet: { owned: item.id },
			$inc: { metalScrap: -price },
			$set: { updatedAt: now },
		}
	);
	if (spent.modifiedCount !== 1) {
		const wallet = await wallets.findOne({ _id: steamId });
		return wallet?.owned?.includes(item.id) ? "owned" : "poor";
	}
	if (price > 0) {
		const key = `buy:${item.id}`;
		await insertOnce(
			db.collection<StoredLedgerEntry>(METAL_LEDGER),
			`${steamId}:${key}`,
			{
				amount: -price,
				applied: true,
				at: now,
				key,
				reason: `Bought ${item.name}`.slice(0, 200),
				steamId,
			}
		);
	}
	return null;
}

/** Scrap in a reward grant: its Refined plus its loose Scrap. */
function grantScrap(grant: StoredRewardGrant & { scrap?: unknown }): number {
	const refined =
		typeof grant.refined === "number" && Number.isFinite(grant.refined)
			? Math.max(0, Math.floor(grant.refined))
			: 0;
	const scrap =
		typeof grant.scrap === "number" && Number.isFinite(grant.scrap)
			? Math.max(0, Math.floor(grant.scrap))
			: 0;
	return refined * SCRAP_PER_REFINED + scrap;
}

/**
 * Credits the metal reward grants (daily duty punches and stars, birthday
 * gifts) into the ledger, each once, keyed grant:<grant id>. Safe to run on
 * every read: a counted grant is skipped.
 */
export async function creditRewardGrantMetal(
	db: Db,
	steamId: string,
	now: Date
): Promise<number> {
	const grants = (await db
		.collection<StoredRewardGrant & { scrap?: number }>(REWARD_GRANTS)
		.find({ kind: "metal", steamId })
		.limit(GRANT_LIMIT)
		.toArray()) as (StoredRewardGrant & { scrap?: number })[];
	const due: MetalCredit[] = grants.flatMap((grant) => {
		const scrap = grantScrap(grant);
		return scrap > 0
			? [
					{
						key: `grant:${grant._id}`,
						reason: `${grant.label || "Metal"} (${grant.source || "reward"})`,
						scrap,
					},
				]
			: [];
	});
	return creditMetalEntries(db, steamId, due, now);
}

/** Indexes for metal, created in the background at start. */
export const ensureMetalIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) =>
			db.collection(METAL_LEDGER).createIndex({ steamId: 1, at: -1 })
		)
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the metal ledger index")
			),
			Effect.orElseSucceed(() => "")
		);
});
