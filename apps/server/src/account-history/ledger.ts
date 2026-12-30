import { HISTORY_PLAY_DAYS, type HistoryKind } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { Database } from "../services/database";

// The part of a merc's history no other collection keeps (#210): XP from
// play and tokens, which a game server only reports as totals, and the items
// play gives or takes back. Bars, bought items, contracts, coins and grants
// have records of their own (sources.ts), and get no second line here.
//
// `renown_account_ledger` holds one line per change, keyed by what made it,
// so doing the same change again writes nothing. Nothing from before the
// ledger is filled in: ACCOUNT_MARKS keeps the day it started.
//
// Every match adds lines, so XP and token lines carry `expiresAt` and go
// after HISTORY_PLAY_DAYS. Item lines stay: there are only so many items.

export const ACCOUNT_LEDGER = "renown_account_ledger";
/** What was counted last per game server and merc (sync-changes.ts), and the
 *  day the ledger started. */
export const ACCOUNT_MARKS = "renown_account_marks";
const START_ID = "start";

const DAY_MS = 86_400_000;

export interface AccountLine {
	_id: string;
	/** Signed: above 0 came in, below 0 went out. */
	amount: number;
	at: Date;
	/** Missing on a line that stays. */
	expiresAt?: Date;
	/** The catalog item of an item line. */
	itemId?: string;
	kind: Exclude<HistoryKind, "bars">;
	/** The last sync counted in a line that grows (XP of one session). */
	lastSequence?: number;
	name: string;
	reason: string;
	/** A game server's id, or words: "Renown". */
	source: string;
	steamId: string;
}

/** When a line from play goes. */
export function playLineExpiry(at: Date): Date {
	return new Date(at.getTime() + HISTORY_PLAY_DAYS * DAY_MS);
}

/** The day the ledger started, or null when it never did. */
export async function ledgerStart(db: Db): Promise<Date | null> {
	const start = await db
		.collection<{ _id: string; at: Date }>(ACCOUNT_MARKS)
		.findOne({ _id: START_ID });
	return start?.at instanceof Date ? start.at : null;
}

export const ensureAccountHistoryIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			const ledger = db.collection(ACCOUNT_LEDGER);
			// biome-ignore assist/source/useSortedKeys: index key order matters
			await ledger.createIndex({ steamId: 1, at: -1, _id: -1 });
			// One merc's lines of one item (item-changes.ts).
			await ledger.createIndex(
				{ steamId: 1, itemId: 1 },
				{ partialFilterExpression: { kind: "items" } }
			);
			await ledger.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
			await insertOnce(
				db.collection<{ _id: string; at: Date }>(ACCOUNT_MARKS),
				START_ID,
				{ at: new Date() }
			);
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the account history indexes")
			),
			Effect.orElseSucceed(() => undefined)
		);
});
