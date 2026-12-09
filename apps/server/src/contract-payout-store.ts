import {
	type AdminContractDefinition,
	contractWeekPeriod,
	normalizeAdminContract,
	parseMasteryContractId,
	seasonContractPeriod,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { announceOnce, insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";

// Contract XP: the "+300 XP" a contract shows is paid once per merc and
// contract period, when a game server's sync first reports the contract
// complete. The API pays it, not the game server on its own, because every
// game server keeps its own contract progress: a merc who finishes the same
// contract on two servers is paid once.
//
// `renown_contract_payouts` holds one document per merc, contract and period,
// keyed steamId:contractId:period. The period is the season ("season-3")
// for season contracts, the UTC day for daily ones and the week, from Tuesday
// 00:00 UTC (contractWeekPeriod in game-data), for weekly ones: the same
// periods the plugin resets contracts on. `announcedAt` is set in the same
// write that hands the payout to a game server, which then pays it.
//
// Not paid here: bonus objectives (they pay CP into their contract, no reward
// of their own), loop contracts (team objectives with their own reward), and
// class mastery ranks (paid by the mastery store).

export const CONTRACT_PAYOUTS = "renown_contract_payouts";

/** Most payouts one sync answer carries; the rest come with the next. */
export const CONTRACT_PAYOUT_NEWS_MAX = 8;

/** The most XP one contract can pay, so a broken setting cannot pay a fortune. */
export const CONTRACT_PAYOUT_XP_CAP = 5000;

export interface ContractPayout {
	id: string;
	title: string;
	xp: number;
}

export interface StoredContractPayout {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	contractId: string;
	paidPeriod: string;
	steamId: string;
	struckAt: Date;
	xp: number;
}

interface PayableContract {
	cadence: string;
	title: string;
	xp: number;
}

/** The contracts of a list that pay XP, by id. */
export function payableContracts(
	contracts: readonly AdminContractDefinition[]
): Map<string, PayableContract> {
	const payable = new Map<string, PayableContract>();
	for (const entry of contracts) {
		if (!entry.id || parseMasteryContractId(entry.id) !== null) {
			continue;
		}
		const contract = normalizeAdminContract(entry);
		const xp = Math.min(
			CONTRACT_PAYOUT_XP_CAP,
			Math.max(0, Math.floor(contract.reward.bonusXp ?? 0))
		);
		if (contract.parent || contract.cadence === "loop" || xp <= 0) {
			continue;
		}
		payable.set(contract.id, {
			cadence: contract.cadence,
			title: contract.reward.title || contract.title,
			xp,
		});
	}
	return payable;
}

/**
 * The contract period a completion belongs to, as the plugin counts it. A
 * season contract pays again in each new season.
 */
export function contractPeriod(
	cadence: string,
	now: Date,
	seasonNumber = 0
): string {
	const seconds = Math.floor(now.getTime() / 1000);
	if (cadence === "daily") {
		return `day-${Math.floor(seconds / 86_400)}`;
	}
	if (cadence === "weekly") {
		return contractWeekPeriod(now.getTime());
	}
	return seasonContractPeriod(seasonNumber);
}

/**
 * Keeps a payout for every paying contract a sync reports complete, and hands
 * out the ones no game server has paid yet. The game server that gets a
 * payout here pays its XP; no later call gets it.
 */
export async function strikeContractPayouts(
	db: Db,
	merc: { serverId: string; steamId: string },
	reported: readonly { completed: boolean; id: string }[],
	payable: ReadonlyMap<string, PayableContract>,
	now: Date,
	seasonNumber = 0
): Promise<ContractPayout[]> {
	const { serverId, steamId } = merc;
	const collection = db.collection<StoredContractPayout>(CONTRACT_PAYOUTS);
	const due = reported.flatMap((entry) => {
		const contract = entry.completed ? payable.get(entry.id) : undefined;
		if (!contract) {
			return [];
		}
		const period = contractPeriod(contract.cadence, now, seasonNumber);
		return [
			{
				contract,
				id: entry.id,
				key: `${steamId}:${entry.id}:${period}`,
				period,
			},
		];
	});
	await Promise.all(
		due.map((entry) =>
			insertOnce(collection, entry.key, {
				announcedAt: null,
				announcedBy: null,
				contractId: entry.id,
				paidPeriod: entry.period,
				steamId,
				struckAt: now,
				xp: entry.contract.xp,
			})
		)
	);
	const payouts: ContractPayout[] = [];
	for (const entry of due) {
		if (payouts.length >= CONTRACT_PAYOUT_NEWS_MAX) {
			break;
		}
		if (await announceOnce(collection, entry.key, now, serverId)) {
			payouts.push({
				id: entry.id,
				title: entry.contract.title,
				xp: entry.contract.xp,
			});
		}
	}
	return payouts;
}

/** Index for the payout reads, created in the background at start. */
export const ensureContractPayoutIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => db.collection(CONTRACT_PAYOUTS).createIndex({ steamId: 1 }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the contract payout index")
			),
			Effect.orElseSucceed(() => "")
		);
});
