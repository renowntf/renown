import {
	CONTRACT_ROTATION_STAR_ID,
	type ContractRotationKind,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { BarCredit } from "./bar-store";
import {
	CONTRACT_PAYOUT_XP_CAP,
	CONTRACT_PAYOUTS,
	type StoredContractPayout,
} from "./contract-payout-store";
import type { RotationPayout } from "./contract-rotation-types";
import { announceOnce, insertOnce, type RewardTaker } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";

// Paying finished rotation contracts the contract payout way
// (contract-payout-store.ts): one payout per merc, contract and period,
// handed to one game server, and the bars as one ledger entry.

/** The payouts this store keeps in renown_contract_payouts. */
export const ROTATION_PAYOUT_SOURCE = "rotation";

/** A rotation payout row as renown_contract_payouts keeps it. */
type StoredRotationPayout = StoredContractPayout & {
	bars?: number;
	kind?: RotationPayout["kind"];
	source?: string;
	title?: string;
};

/** One finished contract (or the weekly star) to pay. */
export interface RotationPayoutEntry {
	bars: number;
	contractId: string;
	kind: RotationPayout["kind"];
	/** The payout period (rotationPayoutPeriod). */
	period: string;
	title: string;
	xp: number;
}

/** The period part of a payout key, the same for every merc. */
export function rotationPayoutPeriod(
	kind: ContractRotationKind,
	periodKey: string
): string {
	return kind === "daily" ? `day-${periodKey}` : `week-${periodKey}`;
}

/**
 * Pays one finished contract: strikes the payout a game server hands out,
 * kept once per key, and answers the bars for the ledger, keyed so they are
 * counted once too.
 */
export async function payRotationContract(
	db: Db,
	steamId: string,
	entry: RotationPayoutEntry,
	now: Date
): Promise<BarCredit> {
	const xp = Math.min(CONTRACT_PAYOUT_XP_CAP, whole(entry.xp));
	await insertOnce(
		db.collection<StoredContractPayout & Record<string, unknown>>(
			CONTRACT_PAYOUTS
		),
		`${steamId}:${entry.contractId}:${entry.period}`,
		{
			announcedAt: null,
			announcedBy: null,
			bars: whole(entry.bars),
			contractId: entry.contractId,
			kind: entry.kind,
			paidPeriod: entry.period,
			source: ROTATION_PAYOUT_SOURCE,
			steamId,
			struckAt: now,
			title: entry.title,
			xp,
		}
	);
	return {
		bars: entry.bars,
		key: `order:${entry.contractId}:${entry.period}`,
		reason: `${entry.title} (contract)`,
	};
}

/** Hands this game server the rotation payouts no game server has paid,
 *  oldest first, at most `room` of them. */
export async function claimRotationPayouts(
	db: Db,
	merc: RewardTaker,
	room: number,
	now: Date
): Promise<RotationPayout[]> {
	if (room <= 0) {
		return [];
	}
	const collection = db.collection<StoredRotationPayout>(CONTRACT_PAYOUTS);
	const owed = await collection
		.find({
			announcedAt: null,
			source: ROTATION_PAYOUT_SOURCE,
			steamId: merc.steamId,
		})
		.sort({ struckAt: 1 })
		.limit(room)
		.toArray();
	const payouts: RotationPayout[] = [];
	for (const payout of owed) {
		if (await announceOnce(collection, payout._id, now, merc)) {
			payouts.push({
				bars: whole(payout.bars),
				id: payout.contractId,
				kind: payout.kind ?? "daily",
				period: payout.paidPeriod,
				title: payout.title ?? "Contract",
				xp: whole(payout.xp),
			});
		}
	}
	return payouts;
}

/**
 * The contracts a merc has finished, all time: renown_contract_payouts keeps
 * one row per merc, contract and period for good, so its rows are the count.
 * The weekly star is left out: it is the bonus for a full week, not a
 * contract. The index is made in contract-rotation-store.ts.
 */
export function countFinishedContracts(
	db: Db,
	steamId: string
): Promise<number> {
	return db.collection<StoredRotationPayout>(CONTRACT_PAYOUTS).countDocuments({
		contractId: { $ne: CONTRACT_ROTATION_STAR_ID },
		steamId,
	});
}
