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
	/** In small letters: what a search looks for. */
	name?: string;
}

export async function markOnline(
	db: Db,
	steamId: string,
	now: Date,
	nameOf: () => Promise<string>
): Promise<void> {
	const seen = db.collection<StoredSeen>(TRADE_SEEN);
	const last = await seen.findOne({ _id: steamId });
	if (last && now.getTime() - last.at.getTime() < WRITE_EVERY_MS) {
		return;
	}
	const name = (await nameOf()).toLowerCase();
	await upsertOnce(() =>
		seen.updateOne(
			{ _id: steamId },
			{ $set: { at: now, name } },
			{ upsert: true }
		)
	);
}

const SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** Mercs whose name starts with `start`, from the index of names here: who
 * never opened Renown since trading began is found by Steam id only. */
export async function seenByName(
	db: Db,
	start: string,
	most: number
): Promise<string[]> {
	const rows = await db
		.collection<StoredSeen>(TRADE_SEEN)
		.find({
			name: new RegExp(`^${start.toLowerCase().replace(SPECIAL, "\\$&")}`),
		})
		.limit(most)
		.toArray();
	return rows.map((row) => row._id);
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
