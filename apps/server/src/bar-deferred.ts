import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";

// Bar credits that came while the wallets were held (bars-ready.ts). Each is
// kept once per merc and key in `renown_bar_deferred`, with nothing written
// to the wallet or the ledger, and paid through creditBars once the wallets
// are released (bar-store payDeferredBarCredits). creditBars counts a key
// once, so a key also sent again by a later sync is still paid once.

export const BAR_DEFERRED = "renown_bar_deferred";

/** Deferred credits read per round trip when they are paid. */
export const DEFERRED_BATCH = 500;

export interface StoredDeferredCredit {
	/** steamId:key */
	_id: string;
	at: Date;
	bars: number;
	key: string;
	reason: string;
	steamId: string;
}

/** Keeps credits for later, each key once per merc. */
export async function deferBarCredits(
	db: Db,
	steamId: string,
	entries: readonly { bars: number; key: string; reason: string }[],
	now: Date
): Promise<void> {
	const deferred = db.collection<StoredDeferredCredit>(BAR_DEFERRED);
	for (const entry of entries) {
		await insertOnce(deferred, `${steamId}:${entry.key}`, {
			at: now,
			bars: entry.bars,
			key: entry.key,
			reason: entry.reason.slice(0, 200),
			steamId,
		});
	}
}

/** The oldest deferred credits, at most DEFERRED_BATCH. */
export async function readDeferredBarCredits(
	db: Db
): Promise<StoredDeferredCredit[]> {
	return (await db
		.collection<StoredDeferredCredit>(BAR_DEFERRED)
		.find({})
		.sort({ at: 1 })
		.limit(DEFERRED_BATCH)
		.toArray()) as StoredDeferredCredit[];
}

/** Forgets one deferred credit once creditBars has counted its key. */
export async function dropDeferredBarCredit(
	db: Db,
	id: string
): Promise<void> {
	await db
		.collection<StoredDeferredCredit>(BAR_DEFERRED)
		.deleteOne({ _id: id });
}
