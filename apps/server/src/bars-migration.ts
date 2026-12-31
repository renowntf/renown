import type { Collection, Db, Document } from "mongodb";

import {
	moveNumberField,
	type StepCount,
	type StoredDoc,
	type StoredId,
} from "./bars-migration-fields";
import {
	migrateContractPayouts,
	migrateHeadBackpacks,
	migrateHeadBanks,
	migrateRewardGrants,
	migrateSeasonPassClaims,
	migrateTunables,
} from "./bars-migration-stores";
import { isRecord } from "./lib/stored-values";

// The move from the three-tier currency to Australium bars, one bar for each
// unit the wallets counted before, so every balance keeps its number. Safe to
// run any number of times, and while an old build still writes: what it
// writes the old way is moved on the next run.
//
//   1. renown_cosmetics: `metalScrap` is added into `bars`, one write per
//      wallet, filtered on the exact value read.
//   2. renown_metal_ledger -> renown_bar_ledger: every entry not in the new
//      collection is inserted (an id already there is kept); the old one is
//      dropped only when every entry is in the new one.
//   3. The stores keeping an amount (bars-migration-stores.ts).
//   4. The renamed tunable keys in renown_game_config `current`.
//
// The server runs it at start, before any route serves
// (bars-migration-start.ts), and tools/migrate-bars.ts runs it by hand, with
// --dry-run to only count.
// This file reads Mongo only through the Db it is given.

const WALLETS = "renown_cosmetics";
const OLD_LEDGER = "renown_metal_ledger";
const LEDGER = "renown_bar_ledger";
/** Ledger entries inserted, or checked, per round trip. */
const LEDGER_BATCH = 500;
/** Mongo's duplicate key error. */
const DUPLICATE_KEY = 11000;

export interface BarsMigrationResult {
	contractPayouts: StepCount;
	dryRun: boolean;
	headBackpacks: StepCount;
	headBanks: StepCount;
	ledger: StepCount & { dropped: boolean };
	rewardGrants: StepCount;
	seasonPassClaims: StepCount;
	tunables: StepCount;
	tunablesHistory: StepCount;
	/** Bars in every wallet before and after; they are equal. In a dry run,
	 *  `after` is what the wallets will hold, and in a run with no wallet to
	 *  move it is `before`. */
	walletTotals: { after: number; before: number };
	wallets: StepCount;
}

/** The sum of one field over every wallet; anything not a number counts 0. */
async function walletSum(db: Db, field: string): Promise<number> {
	const [row] = await db
		.collection<Document>(WALLETS)
		.aggregate<{ total: unknown }>([
			{ $group: { _id: null, total: { $sum: `$${field}` } } },
		])
		.toArray();
	return typeof row?.total === "number" ? row.total : 0;
}

/** The inserted count of an insert that failed on duplicate ids only. */
function insertedPastDuplicates(error: unknown): number | null {
	if (!isRecord(error)) {
		return null;
	}
	const errors: unknown[] = Array.isArray(error.writeErrors)
		? error.writeErrors
		: [error.writeErrors];
	const duplicates = errors.every(
		(entry) => isRecord(entry) && entry.code === DUPLICATE_KEY
	);
	if (!duplicates) {
		return null;
	}
	return typeof error.insertedCount === "number" ? error.insertedCount : 0;
}

/** Inserts a batch, keeping the entries an id is already taken by. */
async function insertNew(
	next: Collection<StoredDoc>,
	batch: StoredDoc[]
): Promise<number> {
	try {
		const inserted = await next.insertMany(batch, { ordered: false });
		return inserted.insertedCount;
	} catch (error) {
		const inserted = insertedPastDuplicates(error);
		if (inserted === null) {
			throw error;
		}
		return inserted;
	}
}

/** How many of these ids the new ledger has. */
async function presentIn(
	next: Collection<StoredDoc>,
	ids: StoredId[]
): Promise<number> {
	return ids.length === 0 ? 0 : next.countDocuments({ _id: { $in: ids } });
}

/**
 * Step 2: the ledger moves to its new name. `found` is the entries the new
 * ledger did not have yet, `changed` the ones this run inserted.
 */
async function moveLedger(
	db: Db,
	dryRun: boolean
): Promise<StepCount & { dropped: boolean }> {
	const exists = await db
		.listCollections({ name: OLD_LEDGER }, { nameOnly: true })
		.toArray();
	if (exists.length === 0) {
		return { changed: 0, dropped: false, found: 0 };
	}
	const old = db.collection<StoredDoc>(OLD_LEDGER);
	const next = db.collection<StoredDoc>(LEDGER);
	let read = 0;
	let found = 0;
	let changed = 0;
	let present = 0;
	let batch: StoredDoc[] = [];
	const flush = async () => {
		const ids = batch.map((entry) => entry._id);
		const had = await presentIn(next, ids);
		found += ids.length - had;
		if (dryRun) {
			present += had;
		} else {
			changed += await insertNew(next, batch);
			present += await presentIn(next, ids);
		}
		batch = [];
	};
	for await (const entry of old.find({}, { sort: { _id: 1 } })) {
		read++;
		batch.push(entry);
		if (batch.length >= LEDGER_BATCH) {
			await flush();
		}
	}
	await flush();
	// An entry an old build adds after the read keeps the old collection for
	// the next run.
	const dropped =
		!dryRun &&
		present === read &&
		(await old.countDocuments()) === read &&
		(await old.drop());
	return { changed, dropped, found };
}

/**
 * Moves every stored currency field to bars (see the steps above). With
 * `dryRun`, counts what it would change and writes nothing.
 */
export async function migrateToBars(
	db: Db,
	options: { dryRun: boolean }
): Promise<BarsMigrationResult> {
	const { dryRun } = options;
	const oldWallets = await walletSum(db, "metalScrap");
	const before = oldWallets + (await walletSum(db, "bars"));
	const wallets = await moveNumberField(
		db,
		WALLETS,
		"metalScrap",
		"bars",
		dryRun
	);
	// With no wallet to move, this run changed none, so a second sum could only
	// show what others wrote meanwhile (the other API process of a release
	// paying a merc) and keep the wallets held for nothing (#998).
	const wroteWallets = !dryRun && wallets.found > 0;
	const after = wroteWallets ? await walletSum(db, "bars") : before;
	const ledger = await moveLedger(db, dryRun);
	const rewardGrants = await migrateRewardGrants(db, dryRun);
	const seasonPassClaims = await migrateSeasonPassClaims(db, dryRun);
	const contractPayouts = await migrateContractPayouts(db, dryRun);
	const headBackpacks = await migrateHeadBackpacks(db, dryRun);
	const headBanks = await migrateHeadBanks(db, dryRun);
	const config = await migrateTunables(db, dryRun);
	return {
		contractPayouts,
		dryRun,
		headBackpacks,
		headBanks,
		ledger,
		rewardGrants,
		seasonPassClaims,
		tunables: config.tunables,
		tunablesHistory: config.history,
		walletTotals: { after, before },
		wallets,
	};
}

/** One line per step, for the start log and the tool. */
export function describeBarsMigration(result: BarsMigrationResult): string[] {
	const line = (name: string, count: StepCount) =>
		`${name}: ${count.found} found, ${count.changed} changed`;
	const totals = result.walletTotals;
	const ledger = result.ledger.dropped ? "dropped" : "kept";
	return [
		`Australium bars migration${result.dryRun ? " (dry run)" : ""}`,
		line(WALLETS, result.wallets),
		`wallet totals: ${totals.before} before, ${totals.after} after`,
		`${line(`${OLD_LEDGER} to ${LEDGER}`, result.ledger)}, old ${ledger}`,
		line("renown_reward_grants", result.rewardGrants),
		line("renown_season_pass_claims", result.seasonPassClaims),
		line("renown_contract_payouts", result.contractPayouts),
		line("renown_head_backpacks", result.headBackpacks),
		line("renown_head_banks", result.headBanks),
		line("renown_game_config tunables", result.tunables),
		line("renown_game_config tunablesHistory", result.tunablesHistory),
	];
}
