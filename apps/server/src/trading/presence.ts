import type { Db } from "mongodb";

import { upsertOnce } from "../lib/mongo-once";
import { TRADE_SEEN } from "./trade-model";

// Who can come to the counter now: a merc whose site asked for the trade
// board in the last minute and a half. Every open page asks twice a minute.

const ONLINE_MS = 90_000;
const WRITE_EVERY_MS = 20_000;

interface StoredSeen {
	_id: string;
	at: Date;
}

export async function markOnline(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	const seen = db.collection<StoredSeen>(TRADE_SEEN);
	const last = await seen.findOne({ _id: steamId });
	if (last && now.getTime() - last.at.getTime() < WRITE_EVERY_MS) {
		return;
	}
	await upsertOnce(() =>
		seen.updateOne({ _id: steamId }, { $set: { at: now } }, { upsert: true })
	);
}

export async function onlineAmong(
	db: Db,
	steamIds: readonly string[],
	now: Date
): Promise<Set<string>> {
	const rows = await db
		.collection<StoredSeen>(TRADE_SEEN)
		.find({
			_id: { $in: [...steamIds] },
			at: { $gt: new Date(now.getTime() - ONLINE_MS) },
		})
		.toArray();
	return new Set(rows.map((row) => row._id));
}

export async function isOnline(
	db: Db,
	steamId: string,
	now: Date
): Promise<boolean> {
	return (await onlineAmong(db, [steamId], now)).has(steamId);
}
