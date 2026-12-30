import {
	isSmissmasContract,
	SEASON_CONTRACTS,
	type SeasonMedal,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { BAR_LEDGER, type StoredLedgerEntry } from "./bar-store";
import { nonNegativeNumber, type StoredServerProgress } from "./domain";
import { isRecord } from "./lib/stored-values";

// The season medals a merc has, of every season: one for each season contract
// they finished, once a season. The same contracts come back every season, so
// a medal is a contract and a season.
//
// A new season starts the season contracts over: the game server counts them
// from 0, and its next sync replaces the merc's progress row. What stays is
// the bar ledger (bar-store.ts). A season contract pays its bars once a
// season under the key `contract:<id>:season-<number>`, and no entry is ever
// removed, so the ledger is the list of the medals. The progress rows add the
// medals whose bars are not in it yet: this sync's, or those of a sync that
// could not credit them.
//
// Smissmas contracts pay a stamp and have a list of their own
// (smissmas-store.ts).

const PAID_CONTRACT = /^contract:(.+):season-(\d+)$/;
/** Steam ids are 17 digits. */
const STEAM_ID = /^\d{17}$/;
const PROGRESS_LIMIT = 64;
const PAID_LIMIT = 5000;

/** The built-in season contracts, which Admin may take off the board. */
const BUILT_IN_IDS: ReadonlySet<string> = new Set(
	SEASON_CONTRACTS.map((contract) => contract.id)
);

/** The contracts a progress row reports complete. */
export function completedContracts(row: unknown): string[] {
	const contracts = isRecord(row) ? row.contracts : undefined;
	if (!Array.isArray(contracts)) {
		return [];
	}
	return contracts.flatMap((contract) =>
		isRecord(contract) &&
		contract.completed === true &&
		typeof contract.id === "string"
			? [contract.id]
			: []
	);
}

/** The ledger keys of the season contracts a merc was paid for. */
export async function readPaidSeasonContracts(
	db: Db,
	steamId: string
): Promise<string[]> {
	if (!STEAM_ID.test(steamId)) {
		return [];
	}
	const paid = await db
		.collection<StoredLedgerEntry>(BAR_LEDGER)
		// The fixed start of the pattern lets the index on _id answer it.
		.find(
			{ _id: new RegExp(`^${steamId}:contract:.+:season-\\d+$`) },
			{ projection: { key: 1 } }
		)
		.limit(PAID_LIMIT)
		.toArray();
	return paid.map((entry) => entry.key);
}

/**
 * A merc's season medals, from their paid contracts and progress rows, by
 * season. `seasonIds` are the contracts of Admin's season board. Season 0
 * stands for no season: a contract paid while Admin has the new pay per season
 * off. It is the same medal as the one its progress row gives a season.
 */
export function seasonMedals(
	paidKeys: readonly string[],
	rows: readonly StoredServerProgress[],
	seasonIds: ReadonlySet<string>
): SeasonMedal[] {
	const medals = new Map<string, SeasonMedal>();
	const add = (contractId: string, season: number) => {
		const known = seasonIds.has(contractId) || BUILT_IN_IDS.has(contractId);
		if (known && !isSmissmasContract({ id: contractId })) {
			medals.set(`${contractId}:${season}`, { contractId, season });
		}
	};
	for (const key of paidKeys) {
		const [, contractId, season] = PAID_CONTRACT.exec(key) ?? [];
		if (contractId && season) {
			add(contractId, Number(season));
		}
	}
	for (const row of rows) {
		for (const contractId of completedContracts(row)) {
			add(contractId, nonNegativeNumber(row.seasonNumber));
		}
	}
	const all = [...medals.values()];
	const inSeason = new Set(
		all.flatMap(({ contractId, season }) => (season > 0 ? [contractId] : []))
	);
	return all
		.filter(({ contractId, season }) => season > 0 || !inSeason.has(contractId))
		.sort((a, b) => a.season - b.season);
}

/** The season medals a merc has, of every season. */
export async function readSeasonMedals(
	db: Db,
	steamId: string,
	seasonIds: ReadonlySet<string>
): Promise<SeasonMedal[]> {
	const [paid, rows] = await Promise.all([
		readPaidSeasonContracts(db, steamId),
		db
			.collection<StoredServerProgress>("renown_server_progress")
			.find({ steamId })
			.limit(PROGRESS_LIMIT)
			.toArray(),
	]);
	return seasonMedals(paid, rows, seasonIds);
}
