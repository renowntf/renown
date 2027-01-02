import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	deferBarCredits,
	dropDeferredBarCredit,
	readDeferredBarCredits,
} from "./bar-deferred";
import { assertBarsReady, barsReady } from "./bars-ready";
import { REWARD_GRANTS, type StoredRewardGrant } from "./birthday-store";
import { insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";

// Australium bars: the Mann Co. Catalog's currency, one whole number. Rules
// in game-data cosmetics.ts and the docs (cosmetics-api.mdx).
//
// - `renown_cosmetics` keeps one wallet per merc, keyed by Steam id: the
//   balance in bars, the items owned, the equipped slots, and the keys of
//   the latest changes (so a replay cannot add twice while it is applied).
// - `renown_bar_ledger` is append-only: one entry per credit or debit,
//   keyed steamId:idempotencyKey, with the reason and the signed amount.
//   Every change to a balance has an entry, and a key is counted once.
//
// A credit is three writes, each safe to repeat:
//   1. the ledger entry is inserted once (applied: false);
//   2. the wallet adds the amount only while the key is not in `credited`,
//      and adds the key in the same write;
//   3. the ledger entry is marked applied.
// A replay that finds the entry applied stops at 1. A replay after a crash
// between 1 and 3 goes on, and 2 refuses a second add. A credit nobody sends
// again after a crash is found open (`owed`) and paid by the merc's next read
// or sync.
//
// `credited` keeps the newest CREDITED_KEEP keys. A trim first marks the
// entry of every key it drops, and counts itself in `trims`; a credit only
// adds while no trim ran since it read its entry. So a key is always in the
// wallet or marked applied, and a late replay cannot add it again.
//
// Spending is in bar-spend.ts and goes the same way.
//
// While the server holds the wallets for the bars migration (bars-ready.ts),
// credits are deferred (bar-deferred.ts) and every other write here throws
// BarsNotReadyError; nothing reaches the wallet or the ledger.
//
// Money rule: bars are earned in play only. No price is ever in dollars.

export const COSMETIC_WALLETS = "renown_cosmetics";
export const BAR_LEDGER = "renown_bar_ledger";

/** Most bars one credit may add, so a bug cannot pay a fortune. */
export const CREDIT_MAX_BARS = 900;
/** Credit keys the wallet keeps; it is trimmed back to half past this. */
const CREDITED_KEEP = 256;
/** Steam ids are 17 digits. */
const STEAM_ID = /^\d{17}$/;
/** An idempotency key: printable, no spaces, short. */
const LEDGER_KEY = /^[\x21-\x7e]{1,200}$/;
/** Most reward grants read for one merc. */
const GRANT_LIMIT = 5000;

/** What one open trade holds of a merc's things. */
export interface StoredTradeHold {
	at: Date;
	stacks: { count: number; itemId: string }[];
	trade: string;
	until: Date;
}

export interface StoredWallet {
	/** The Steam id. */
	_id: string;
	/** Balance in Australium bars, never below 0. */
	bars: number;
	/** Ledger keys of the newest credits and debits, oldest first. */
	credited: string[];
	/** Keys put in `credited` in all; a trim only goes through while it is
	 *  unchanged. */
	creditCount: number;
	createdAt: Date;
	/** Equipped item id per slot; null or missing means empty. */
	equipped: Record<string, string | null>;
	/** What open trades hold. This and the next five are the trades' own
	 *  fields: only trading/wallet-trades.ts writes them. */
	holds?: StoredTradeHold[];
	/** Items on their way in or out in a swap that is not finished. */
	moving?: string[];
	/** Item ids owned (bought or earned). Free items are not stored. */
	owned: string[];
	/** Items that came by a trade and are still here. */
	received?: string[];
	/** The merc's own words for their custom title (custom-title-store.ts);
	 *  null once a chat mute took them away. */
	titleText?: string | null;
	/** What was traded on one UTC day, for the daily limits. */
	tradeDay?: {
		bars: number;
		/** Bars that came in. */
		barsIn?: number;
		day: string;
		/** Worth in bars given for nothing in return. */
		lost?: number;
		trades: number;
	};
	/** Goes up with every write to the trades' fields. */
	tradeRev?: number | null;
	/** The steps of trades that are done. */
	tradeSteps?: string[];
	/** Trims of `credited` so far; missing before the first. */
	trims?: number | null;
	updatedAt: Date;
	/** The sheen picked for one weapon, by roster id (weapon-sheens-store.ts);
	 *  null once cleared, missing before the first pick. */
	weaponSheens?: Record<string, string | null>;
	/** Owned Australium weapons the merc took off (cosmetics-store.ts
	 *  wearCosmeticWeapon); missing means every owned one is worn. */
	weaponsOff?: string[];
}

export interface StoredLedgerEntry {
	/** steamId:key */
	_id: string;
	/** Signed bars: positive for a credit, negative for a debit. */
	amount: number;
	applied: boolean;
	at: Date;
	/** The idempotency key, unique per merc. */
	key: string;
	/** On a credit that is due while `applied` is false. An open entry from
	 *  before this field may have been paid, so only its source pays it. */
	owed?: boolean;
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
	assertBarsReady();
	await insertOnce(db.collection<StoredWallet>(COSMETIC_WALLETS), steamId, {
		bars: 0,
		createdAt: now,
		credited: [],
		creditCount: 0,
		equipped: {},
		owned: [],
		updatedAt: now,
	});
}

/** The merc's wallet, or null before their first bars or item. */
export async function readWallet(
	db: Db,
	steamId: string
): Promise<StoredWallet | null> {
	const wallet = await db
		.collection<StoredWallet>(COSMETIC_WALLETS)
		.findOne({ _id: steamId });
	return wallet ?? null;
}

/**
 * Marks applied every open entry whose key the merc's wallet holds: a crash
 * came between the two writes. Answers the entries that are still open.
 */
export async function settleLedger(
	db: Db,
	steamId: string
): Promise<StoredLedgerEntry[]> {
	const ledger = db.collection<StoredLedgerEntry>(BAR_LEDGER);
	const open = await ledger.find({ applied: false, steamId }).toArray();
	if (open.length === 0) {
		return [];
	}
	const wallet = await readWallet(db, steamId);
	const held = new Set(wallet?.credited ?? []);
	for (const entry of open) {
		if (held.has(entry.key)) {
			await ledger.updateOne({ _id: entry._id }, { $set: { applied: true } });
		}
	}
	return open.filter((entry) => !held.has(entry.key));
}

/** Keeps the newest keys only. Lost races are harmless. */
async function trimCredited(db: Db, steamId: string): Promise<void> {
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	const wallet = await wallets.findOne({ _id: steamId });
	const credited = Array.isArray(wallet?.credited) ? wallet.credited : [];
	if (!wallet || credited.length <= CREDITED_KEEP) {
		return;
	}
	await settleLedger(db, steamId);
	await wallets.updateOne(
		{ _id: steamId, creditCount: wallet.creditCount },
		{
			$inc: { trims: 1 },
			$set: { credited: credited.slice(-CREDITED_KEEP / 2) },
		}
	);
}

/**
 * Credits bars to a merc once per idempotency key. True when this call added
 * them; false for a replay, a key already counted, or input that is refused
 * (a Steam id that is not 17 digits, a non-whole or non-positive amount,
 * more than CREDIT_MAX_BARS, an empty or overlong key).
 *
 * Keys are per merc. Name them after the source event so a replay of the
 * same event gives the same key: "wave:<serverId>:<runId>:<wave>",
 * "contract:<contractId>:<period>", "order:<orderId>:<period>".
 *
 * While the wallets are held (bars-ready.ts) the credit is deferred and
 * paid once they are released; this call answers false.
 *
 * This signature is shared with other features (daily orders, weekly
 * operations); keep it stable.
 */
export async function creditBars(
	db: Db,
	steamId: string,
	bars: number,
	reason: string,
	idempotencyKey: string,
	now?: Date
): Promise<boolean> {
	if (
		!STEAM_ID.test(steamId) ||
		!Number.isInteger(bars) ||
		bars <= 0 ||
		bars > CREDIT_MAX_BARS ||
		!LEDGER_KEY.test(idempotencyKey)
	) {
		return false;
	}
	const at = validDate(now);
	if (!barsReady()) {
		await deferBarCredits(
			db,
			steamId,
			[{ bars, key: idempotencyKey, reason }],
			at
		);
		return false;
	}
	const ledger = db.collection<StoredLedgerEntry>(BAR_LEDGER);
	const entryId = `${steamId}:${idempotencyKey}`;
	const inserted = await insertOnce(ledger, entryId, {
		amount: bars,
		applied: false,
		at,
		key: idempotencyKey,
		owed: true,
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
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	// The wallet before the entry: a key trimmed before this read has its
	// entry marked, and a trim after it stops the add below.
	const trims = (await wallets.findOne({ _id: steamId }))?.trims ?? null;
	const entry = await ledger.findOne({ _id: entryId });
	if (entry?.applied === true) {
		return false;
	}
	// The amount from the ledger entry, so a replay with another amount
	// cannot change what the key is worth.
	const amount = entry && entry.amount > 0 ? entry.amount : bars;
	const added = await wallets.updateOne(
		{ _id: steamId, credited: { $ne: idempotencyKey }, trims },
		{
			$addToSet: { credited: idempotencyKey },
			$inc: { bars: amount, creditCount: 1 },
			$set: { updatedAt: at },
		}
	);
	if (added.modifiedCount !== 1) {
		const wallet = await wallets.findOne({ _id: steamId });
		if (!wallet?.credited?.includes(idempotencyKey)) {
			// A trim ran meanwhile: look again.
			return creditBars(db, steamId, bars, reason, idempotencyKey, at);
		}
	}
	await ledger.updateOne({ _id: entryId }, { $set: { applied: true } });
	if (added.modifiedCount === 1) {
		await trimCredited(db, steamId);
		return true;
	}
	return false;
}

/** One credit for creditBarEntries. */
export interface BarCredit {
	bars: number;
	key: string;
	reason: string;
}

/**
 * Credits many entries for one merc, each once. Keys already counted are
 * skipped with one read, so a sync that reports the same contracts again
 * costs one query. Returns the bars this call added. While the wallets are
 * held, every entry is deferred (see creditBars) and it returns 0.
 */
export async function creditBarEntries(
	db: Db,
	steamId: string,
	entries: readonly BarCredit[],
	now: Date
): Promise<number> {
	if (entries.length === 0 || !STEAM_ID.test(steamId)) {
		return 0;
	}
	if (!barsReady()) {
		await deferBarCredits(db, steamId, entries, now);
		return 0;
	}
	const counted = await db
		.collection<StoredLedgerEntry>(BAR_LEDGER)
		.find(
			{
				_id: { $in: entries.map((entry) => `${steamId}:${entry.key}`) },
				applied: true,
			},
			{ projection: { key: 1 } }
		)
		.toArray();
	const done = new Set(counted.map((entry) => entry.key));
	let added = 0;
	for (const entry of entries) {
		if (done.has(entry.key)) {
			continue;
		}
		done.add(entry.key);
		if (
			await creditBars(db, steamId, entry.bars, entry.reason, entry.key, now)
		) {
			added += entry.bars;
		}
	}
	return added;
}

/** The bars in a reward grant, a whole number not below 0. */
function grantBars(grant: StoredRewardGrant): number {
	return typeof grant.bars === "number" && Number.isFinite(grant.bars)
		? Math.max(0, Math.floor(grant.bars))
		: 0;
}

/**
 * The credits of the merc's bar reward grants (daily duty punches and stars,
 * level milestones, birthday gifts), keyed grant:<grant id>, for
 * creditBarEntries: it skips the ones already counted.
 * It also finishes what a crash left open in the merc's ledger: a change the
 * wallet has is marked, and a credit it still owes is among the answer.
 * While the wallets are held there are none; the grants wait.
 */
export async function grantBarCredits(
	db: Db,
	steamId: string
): Promise<BarCredit[]> {
	if (!barsReady()) {
		return [];
	}
	const [grants, open] = await Promise.all([
		db
			.collection<StoredRewardGrant>(REWARD_GRANTS)
			.find(
				{ kind: "bars", steamId },
				{ projection: { bars: 1, label: 1, source: 1 } }
			)
			.limit(GRANT_LIMIT)
			.toArray(),
		settleLedger(db, steamId),
	]);
	const due: BarCredit[] = grants.flatMap((grant) => {
		const bars = grantBars(grant);
		return bars > 0
			? [
					{
						bars,
						key: `grant:${grant._id}`,
						reason: `${grant.label || "Australium bars"} (${grant.source || "reward"})`,
					},
				]
			: [];
	});
	for (const entry of open) {
		if (entry.owed === true && entry.amount > 0) {
			due.push({ bars: entry.amount, key: entry.key, reason: entry.reason });
		}
	}
	return due;
}

/**
 * Credits what grantBarCredits finds, each once. Safe to run on every read.
 * Returns the bars this call added.
 */
export async function creditRewardGrantBars(
	db: Db,
	steamId: string,
	now: Date
): Promise<number> {
	return await creditBarEntries(
		db,
		steamId,
		await grantBarCredits(db, steamId),
		now
	);
}

/**
 * Pays the credits deferred while the wallets were held, oldest first, each
 * through creditBars (so a key already counted adds nothing) and then
 * forgotten. Returns how many it went through. Call once they are released.
 */
export async function payDeferredBarCredits(
	db: Db,
	now: Date
): Promise<number> {
	assertBarsReady();
	let paid = 0;
	let batch = await readDeferredBarCredits(db);
	while (batch.length > 0) {
		for (const entry of batch) {
			await creditBars(
				db,
				entry.steamId,
				entry.bars,
				entry.reason,
				entry.key,
				now
			);
			await dropDeferredBarCredit(db, entry._id);
			paid++;
		}
		batch = await readDeferredBarCredits(db);
	}
	return paid;
}

/** Indexes for the bar ledger, created in the background at start. */
export const ensureBarIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			const ledger = db.collection(BAR_LEDGER);
			await ledger.createIndex({ steamId: 1, at: -1 });
			// The few open entries, read on every sync (settleLedger).
			return await ledger.createIndex(
				{ steamId: 1 },
				{ partialFilterExpression: { applied: false } }
			);
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the bar ledger index")
			),
			Effect.orElseSucceed(() => "")
		);
});
