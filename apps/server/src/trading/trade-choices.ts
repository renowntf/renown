import { TRADE_BLOCKS_MAX } from "@renown/game-data";
import type { Db } from "mongodb";

import { upsertOnce } from "../lib/mongo-once";
import { TRADE_CHOICES } from "./trade-model";

// What a merc chose for trading: who they do not trade with, and whether
// others may look into their backpack.

interface StoredChoices {
	_id: string;
	blocked?: string[];
	hidesGoods?: boolean;
	updatedAt: Date;
}

export interface TradeChoices {
	blocked: readonly string[];
	hidesGoods: boolean;
}

export async function readChoices(
	db: Db,
	steamId: string
): Promise<TradeChoices> {
	const kept = await db
		.collection<StoredChoices>(TRADE_CHOICES)
		.findOne({ _id: steamId });
	return {
		blocked: kept?.blocked ?? [],
		hidesGoods: kept?.hidesGoods === true,
	};
}

export async function saveHidesGoods(
	db: Db,
	steamId: string,
	hidesGoods: boolean,
	now: Date
): Promise<void> {
	await upsertOnce(() =>
		db
			.collection<StoredChoices>(TRADE_CHOICES)
			.updateOne(
				{ _id: steamId },
				{ $set: { hidesGoods, updatedAt: now } },
				{ upsert: true }
			)
	);
}

/** Blocks a merc or lets them in again. False when the list is full. */
export async function saveBlock(
	db: Db,
	steamId: string,
	other: string,
	blocked: boolean,
	now: Date
): Promise<boolean> {
	const { blocked: before } = await readChoices(db, steamId);
	if (
		blocked &&
		!before.includes(other) &&
		before.length >= TRADE_BLOCKS_MAX
	) {
		return false;
	}
	await upsertOnce(() =>
		db.collection<StoredChoices>(TRADE_CHOICES).updateOne(
			{ _id: steamId },
			{
				...(blocked
					? { $addToSet: { blocked: other } }
					: { $pull: { blocked: other } }),
				$set: { updatedAt: now },
			},
			{ upsert: true }
		)
	);
	return true;
}

/** Why these two do not trade, in words for `steamId`, or null when they may.
 * Who was blocked reads the same words as for any other reason. */
export async function blockWords(
	db: Db,
	steamId: string,
	other: string,
	otherName: string
): Promise<string | null> {
	const [mine, theirs] = await Promise.all([
		readChoices(db, steamId),
		readChoices(db, other),
	]);
	if (mine.blocked.includes(other)) {
		return `You blocked ${otherName}. Unblock them first.`;
	}
	return theirs.blocked.includes(steamId)
		? `${otherName} cannot trade right now.`
		: null;
}

/** The mercs among `others` who blocked `steamId` or are blocked by them. */
export async function apartFrom(
	db: Db,
	steamId: string,
	others: readonly string[]
): Promise<Set<string>> {
	const [mine, theirs] = await Promise.all([
		readChoices(db, steamId),
		db
			.collection<StoredChoices>(TRADE_CHOICES)
			.find({ _id: { $in: [...others] }, blocked: steamId })
			.toArray(),
	]);
	return new Set([...mine.blocked, ...theirs.map((row) => row._id)]);
}
