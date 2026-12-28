import { Clock, Duration, Effect } from "effect";
import type { Db } from "mongodb";

import { payBackAustraliums } from "./australium-payback";
import { payDeferredBarCredits } from "./bar-store";
import {
	type BarsMigrationResult,
	describeBarsMigration,
	migrateToBars,
} from "./bars-migration";
import { barsReady, releaseBars } from "./bars-ready";
import { Database } from "./services/database";

// The bars migration (bars-migration.ts) as the server runs it. The server
// holds the bar wallets from its first line (bars-ready.ts) and runs it once
// before any route serves; its counts go in the log. The wallets are
// released only when a run keeps the wallet totals. A run that fails, or
// finds the totals differ, leaves them held and the server serves anyway (a
// crash loop would take the API down); retryBarsMigration runs it again in
// the background, 30 seconds later and then doubling up to 10 minutes,
// until one passes. Once released, the credits deferred while held are
// paid, and the four Australium purchases of #350 are paid back once
// (australium-payback.ts).
//
// Each run also moves what is left in renown_metal_ledger: moveLedger in
// bars-migration.ts runs every time, inserts only the entries the new
// ledger lacks, and finds nothing once the old collection is dropped.

/** The wait before the first retry, doubled after each failed one. */
export const RETRY_FIRST_MS = 30_000;
/** The longest wait between two runs. */
export const RETRY_MAX_MS = 600_000;

/** One migration run against the database. */
export type BarsMigrate = (db: Db) => Promise<BarsMigrationResult>;

const migrateForReal: BarsMigrate = (db) =>
	migrateToBars(db, { dryRun: false });

/** One run, logged line by line. True when the wallet totals held. */
function runMigration(migrate: BarsMigrate) {
	return Effect.gen(function* () {
		const database = yield* Database;
		yield* Effect.logInfo("Australium bars migration starting");
		const result = yield* database.run(migrate);
		for (const line of describeBarsMigration(result)) {
			yield* Effect.logInfo(line);
		}
		const totals = result.walletTotals;
		if (totals.before !== totals.after) {
			yield* Effect.logError(
				`Wallet totals differ: ${totals.before} before, ${totals.after} after`
			);
			yield* Effect.logError(
				"The Australium bar wallets stay held until a run keeps the totals"
			);
			return false;
		}
		return true;
	}).pipe(
		Effect.catchCause((cause) =>
			Effect.logError("The Australium bars migration failed", cause).pipe(
				Effect.as(false)
			)
		)
	);
}

/** Pays the credits deferred while held. True when none is left. */
const payDeferred = Effect.gen(function* () {
	const database = yield* Database;
	const now = new Date(yield* Clock.currentTimeMillis);
	const paid = yield* database.run((db) => payDeferredBarCredits(db, now));
	if (paid > 0) {
		yield* Effect.logInfo(`Australium bars: ${paid} held credits paid`);
	}
	return true;
}).pipe(
	Effect.catchCause((cause) =>
		Effect.logError(
			"Renown could not pay the held Australium bar credits",
			cause
		).pipe(Effect.as(false))
	)
);

/** Pays the Australium purchases of #350 back, once. True when it went
 *  through; a count that is not the expected one is logged, not retried. */
const payBack = Effect.gen(function* () {
	const database = yield* Database;
	const now = new Date(yield* Clock.currentTimeMillis);
	const result = yield* database.run((db) => payBackAustraliums(db, now));
	const line = `Australium payback (#350): ${result.found} purchases found, ${result.paid} paid back now, the buyers' balances together ${result.balances.before} before and ${result.balances.after} after`;
	if (result.refused) {
		yield* Effect.logError(`${line}. Not what was counted: nobody was paid`);
	} else {
		yield* Effect.logInfo(line);
	}
	return true;
}).pipe(
	Effect.catchCause((cause) =>
		Effect.logError(
			"Renown could not pay the Australium purchases back",
			cause
		).pipe(Effect.as(false))
	)
);

/**
 * While the wallets are held, one migration run, releasing them when it
 * keeps the totals; then the deferred credits and the Australium payback.
 * True when all are done.
 */
export function settleBars(migrate: BarsMigrate = migrateForReal) {
	return Effect.gen(function* () {
		if (!barsReady()) {
			if (!(yield* runMigration(migrate))) {
				return false;
			}
			releaseBars();
			yield* Effect.logInfo("Australium bar wallets released");
		}
		if (!(yield* payDeferred)) {
			return false;
		}
		return yield* payBack;
	});
}

/** The run at start (index.ts), before any route serves. */
export const migrateBarsAtStart = settleBars();

/**
 * Runs settleBars again until it passes, waiting `firstMs` and doubling up
 * to `maxMs` between runs. index.ts forks it when the start run did not pass.
 */
export function retryBarsMigration(
	options: { firstMs?: number; maxMs?: number; migrate?: BarsMigrate } = {}
) {
	const {
		firstMs = RETRY_FIRST_MS,
		maxMs = RETRY_MAX_MS,
		migrate = migrateForReal,
	} = options;
	return Effect.gen(function* () {
		let wait = firstMs;
		let settled = false;
		while (!settled) {
			yield* Effect.logWarning(
				`Australium bars migration: next run in ${Math.round(wait / 1000)} s`
			);
			yield* Effect.sleep(Duration.millis(wait));
			settled = yield* settleBars(migrate);
			wait = Math.min(wait * 2, maxMs);
		}
	});
}
