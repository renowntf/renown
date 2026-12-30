import {
	type AdminContractDefinition,
	normalizeAdminContract,
	parseMasteryContractId,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	dueContractPayouts,
	type ReportedContract,
} from "./contract-payout-period";
import { announceOnce, insertOnce, type RewardTaker } from "./lib/mongo-once";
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
// periods the plugin resets contracts on. A sync names the period of each
// contract it reports, and the payout is keyed by that one
// (contract-payout-period.ts), so a game server whose period is not the
// API's cannot be paid twice for one completion. `announcedAt` is set in the same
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
	/** What it was earned in (a day, a week, a season or a round): the same
	 *  contract pays again in the next, and that is news of its own. */
	period?: string;
	title: string;
	xp: number;
}

export interface StoredContractPayout {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	contractId: string;
	paidPeriod: string;
	/** Set on the rows another store hands out (contract-rotation-payouts.ts). */
	source?: string | null;
	steamId: string;
	struckAt: Date;
	title?: string;
	xp: number;
}

export interface PayableContract {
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
 * Keeps a payout for every paying contract a sync reports complete, and hands
 * out the merc's payouts no game server has yet, oldest first: also one whose
 * contract is no longer reported. The game server that gets a payout here
 * pays its XP; no later call gets it.
 */
export async function strikeContractPayouts(
	db: Db,
	merc: RewardTaker,
	reported: readonly ReportedContract[],
	payable: ReadonlyMap<string, PayableContract>,
	now: Date,
	seasonNumber = 0
): Promise<ContractPayout[]> {
	const { steamId } = merc;
	const collection = db.collection<StoredContractPayout>(CONTRACT_PAYOUTS);
	const due = dueContractPayouts(steamId, reported, payable, now, seasonNumber);
	await Promise.all(
		due.map((entry) =>
			insertOnce(collection, entry.key, {
				announcedAt: null,
				announcedBy: null,
				contractId: entry.id,
				paidPeriod: entry.period,
				steamId,
				struckAt: now,
				title: entry.contract.title,
				xp: entry.contract.xp,
			})
		)
	);
	const waiting = await collection
		.find({ announcedAt: null, source: null, steamId })
		.sort({ struckAt: 1 })
		.limit(CONTRACT_PAYOUT_NEWS_MAX)
		.toArray();
	const payouts: ContractPayout[] = [];
	for (const payout of waiting) {
		if (await announceOnce(collection, payout._id, now, merc)) {
			payouts.push({
				id: payout.contractId,
				period: payout.paidPeriod,
				title:
					payout.title ?? payable.get(payout.contractId)?.title ?? "Contract",
				xp: payout.xp,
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
