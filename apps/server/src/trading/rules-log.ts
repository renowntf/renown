import {
	parseTradeRules,
	TRADE_CHANGES_MAX,
	type TradeRules,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { pauseAfter, safeCollection } from "./safe-db";
import { TRADE_RULES, TRADE_RULES_LOG } from "./trade-model";

// Saving the rules Admin sets, and the log of every change. The rules and
// their last change are one write, which asks for the revision it read. The
// log row is written after it, and by whoever saves or reads next when a
// request stopped in between, so no change goes missing.

const WRITE_TRIES = 12;

export interface RulesChange {
	at: Date;
	by: { id: string; name: string };
	from: TradeRules;
	rev: number;
	to: TradeRules;
}

export interface StoredRules {
	_id: string;
	change?: RulesChange;
	/** Offers made so far, on the document `offers`. */
	n?: number;
	rev?: number;
	rules?: unknown;
	updatedAt?: Date;
}

const rulesOf = (db: Db) => safeCollection<StoredRules>(db, TRADE_RULES);
const logOf = (db: Db) =>
	safeCollection<RulesChange & { _id: string }>(db, TRADE_RULES_LOG);

async function writeLog(
	db: Db,
	change: RulesChange | undefined
): Promise<void> {
	if (change) {
		await insertOnce(logOf(db), `r${change.rev}`, change);
	}
}

/** Saves the rules. `seen` are the ones the change was made from: null when
 * others are set by now. Without it the save goes over whatever is there. */
export async function saveTradeRules(
	db: Db,
	rules: TradeRules,
	by: { id: string; name: string },
	now: Date,
	seen?: TradeRules
): Promise<TradeRules | null> {
	const to = parseTradeRules(rules);
	const old = seen && JSON.stringify(parseTradeRules(seen));
	for (let attempt = 0; attempt < WRITE_TRIES; attempt++) {
		const kept = await rulesOf(db).findOne({ _id: "rules" });
		await writeLog(db, kept?.change);
		const from = parseTradeRules(kept?.rules);
		if (kept && JSON.stringify(from) === JSON.stringify(to)) {
			return to;
		}
		if (old !== undefined && old !== JSON.stringify(from)) {
			return null;
		}
		const rev = (kept?.rev ?? 0) + 1;
		const change = {
			at: now,
			by: { id: by.id, name: by.name },
			from,
			rev,
			to,
		};
		const fields = { change, rev, rules: to, updatedAt: now };
		const written = kept
			? (
					await rulesOf(db).updateOne(
						{ _id: "rules", rev: kept.rev ?? null } as never,
						{ $set: fields }
					)
				).modifiedCount === 1
			: await insertOnce(rulesOf(db), "rules", fields);
		if (written) {
			await writeLog(db, change);
			return to;
		}
		await pauseAfter(attempt);
	}
	throw new Error("The trade rules could not be written");
}

/** The newest changes of the rules, newest first. */
export async function rulesChanges(db: Db): Promise<RulesChange[]> {
	const kept = await rulesOf(db).findOne({ _id: "rules" });
	await writeLog(db, kept?.change);
	return await logOf(db)
		.find({})
		.sort({ rev: -1 })
		.limit(TRADE_CHANGES_MAX)
		.toArray();
}
