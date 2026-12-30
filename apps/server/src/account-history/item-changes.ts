import { cosmeticItem } from "@renown/game-data";
import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { ACCOUNT_LEDGER, type AccountLine } from "./ledger";

// The history line of an item that play gives, or that is taken back.
//
// Call it before the wallet is written. When the wallet write is then lost,
// the step runs again and finds its line here already: the last line of an
// item always says which way it went, so the same way twice is one change.
// An item given, taken back and given again has three lines.

export interface ItemChange {
	/** 1 for an item that comes in, -1 for one that goes. */
	amount: -1 | 1;
	at: Date;
	itemId: string;
	reason: string;
	source: string;
	steamId: string;
}

export async function recordItemChange(
	db: Db,
	change: ItemChange
): Promise<void> {
	const { amount, at, itemId, reason, source, steamId } = change;
	const ledger = db.collection<AccountLine>(ACCOUNT_LEDGER);
	const lines = await ledger
		.find({ itemId, kind: "items", steamId })
		.toArray();
	const id = (count: number) => `${steamId}:item:${itemId}:${count}`;
	const last = lines.find((line) => line._id === id(lines.length));
	if (last?.amount === amount) {
		return;
	}
	await insertOnce(ledger, id(lines.length + 1), {
		amount,
		at,
		itemId,
		kind: "items",
		name: cosmeticItem(itemId)?.name ?? itemId,
		reason,
		source,
		steamId,
	});
}
