import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { safeCollection } from "./safe-db";
import { TRADE_COUNTS } from "./trade-model";

// How often a merc did something in this hour. The count goes up in one
// conditional write, so requests sent together, to any API process, are
// counted one after the other. A row deletes itself when its hour is over.

const HOUR_MS = 3_600_000;

interface StoredCount {
	_id: string;
	keepUntil: Date;
	n: number;
}

const rowOf = (key: string, now: Date) =>
	`${key}:${Math.floor(now.getTime() / HOUR_MS)}`;

/** Counts one, or answers false when `key` had its `most` in this hour. */
export async function takeCount(
	db: Db,
	key: string,
	most: number,
	now: Date
): Promise<boolean> {
	const counts = safeCollection<StoredCount>(db, TRADE_COUNTS);
	const _id = rowOf(key, now);
	await insertOnce(counts, _id, {
		keepUntil: new Date(now.getTime() + 2 * HOUR_MS),
		n: 0,
	});
	const counted = await counts.updateOne(
		{ _id, n: { $lt: most } },
		{ $inc: { n: 1 } }
	);
	return counted.modifiedCount === 1;
}

/** Takes one count back: what it was for did not happen after all. */
export async function giveCountBack(
	db: Db,
	key: string,
	now: Date
): Promise<void> {
	await safeCollection<StoredCount>(db, TRADE_COUNTS).updateOne(
		{ _id: rowOf(key, now), n: { $gt: 0 } },
		{ $inc: { n: -1 } }
	);
}
