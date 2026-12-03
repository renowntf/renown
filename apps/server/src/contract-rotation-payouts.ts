import type { ContractRotationKind } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	CONTRACT_PAYOUT_XP_CAP,
	CONTRACT_PAYOUTS,
	type StoredContractPayout,
} from "./contract-payout-store";
import type { RotationPayout } from "./contract-rotation-types";
import { announceOnce, insertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";
import type { MetalCredit } from "./metal-store";

// Paying finished rotation contracts the contract payout way
// (contract-payout-store.ts): one payout per merc, contract and period,
// handed to one game server, and the metal as one ledger entry.

/** The payouts this store keeps in renown_contract_payouts. */
export const ROTATION_PAYOUT_SOURCE = "rotation";

/** A rotation payout row as renown_contract_payouts keeps it. */
type StoredRotationPayout = StoredContractPayout & {
	kind?: RotationPayout["kind"];
	metalScrap?: number;
	source?: string;
	title?: string;
};

/** One finished contract (or the weekly star) to pay. */
export interface RotationPayoutEntry {
	contractId: string;
	kind: RotationPayout["kind"];
	metalScrap: number;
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
 * kept once per key, and answers the metal for the ledger, keyed so it is
 * counted once too.
 */
export async function payRotationContract(
	db: Db,
	steamId: string,
	entry: RotationPayoutEntry,
	now: Date
): Promise<MetalCredit> {
	const xp = Math.min(CONTRACT_PAYOUT_XP_CAP, whole(entry.xp));
	await insertOnce(
		db.collection<StoredContractPayout & Record<string, unknown>>(
			CONTRACT_PAYOUTS
		),
		`${steamId}:${entry.contractId}:${entry.period}`,
		{
			announcedAt: null,
			announcedBy: null,
			contractId: entry.contractId,
			kind: entry.kind,
			metalScrap: whole(entry.metalScrap),
			paidPeriod: entry.period,
			source: ROTATION_PAYOUT_SOURCE,
			steamId,
			struckAt: now,
			title: entry.title,
			xp,
		}
	);
	return {
		key: `order:${entry.contractId}:${entry.period}`,
		reason: `${entry.title} (contract)`,
		scrap: entry.metalScrap,
	};
}

/** Hands this game server the rotation payouts no game server has paid,
 *  oldest first, at most `room` of them. */
export async function claimRotationPayouts(
	db: Db,
	merc: { serverId: string; steamId: string },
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
		if (await announceOnce(collection, payout._id, now, merc.serverId)) {
			payouts.push({
				id: payout.contractId,
				kind: payout.kind ?? "daily",
				metalScrap: whole(payout.metalScrap),
				title: payout.title ?? "Contract",
				xp: whole(payout.xp),
			});
		}
	}
	return payouts;
}
