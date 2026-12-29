import {
	CONTRACT_TRACK_MAX,
	type ContractTrackAnswer,
	rotationPeriodKey,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { contractsOf, readBoard, stillOpen } from "./contract-rotation-board";
import type { RotationRefusal } from "./contract-rotation-types";
import { insertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";

// Tracked contracts: the daily orders and weekly operations a merc pins on
// the site to follow in game, in the side panel (side_panel.inc). One
// document per merc in `renown_tracked_contracts`, with at most
// CONTRACT_TRACK_MAX open contracts. Every write drops the ids that are
// finished, rerolled away or from an ended day or week, so an old one never
// holds a place. A write only goes through on the list it read (`changes`),
// so two at once cannot track more than the limit.

export const TRACKED_CONTRACTS = "renown_tracked_contracts";

export interface StoredTrackedContracts {
	/** The merc's Steam id. */
	_id: string;
	/** Writes so far: the next one names the count it read. */
	changes: number;
	/** Contract ids, in the order they were tracked. */
	ids: string[];
	updatedAt: Date;
}

/** The contract ids a merc tracks. Some may be off the board by now. */
export async function readTrackedContracts(
	db: Db,
	steamId: string
): Promise<ReadonlySet<string>> {
	const stored = await db
		.collection<StoredTrackedContracts>(TRACKED_CONTRACTS)
		.findOne({ _id: steamId });
	return new Set(Array.isArray(stored?.ids) ? stored.ids : []);
}

/** Every contract on the merc's boards now, and whether it is still open. */
async function openContracts(
	db: Db,
	steamId: string,
	now: Date
): Promise<ReadonlyMap<string, boolean>> {
	const boards = await Promise.all(
		(["daily", "weekly"] as const).map((kind) =>
			readBoard(db, steamId, kind, rotationPeriodKey(kind, now.getTime()), now)
		)
	);
	return new Map(
		boards.flatMap((board) =>
			contractsOf(board).map(
				(contract): [string, boolean] => [
					contract.id,
					stillOpen(board, contract),
				]
			)
		)
	);
}

/**
 * `POST /api/renown/contracts/track`: tracks one open contract of the merc's
 * board, or stops tracking it. Sent again it changes nothing and answers the
 * same list.
 */
export async function trackContract(
	db: Db,
	steamId: string,
	contractId: string,
	tracked: boolean,
	now: Date
): Promise<ContractTrackAnswer | RotationRefusal> {
	const open = await openContracts(db, steamId, now);
	if (tracked && !open.has(contractId)) {
		return { error: "That contract is not on your board.", status: 404 };
	}
	if (tracked && !open.get(contractId)) {
		return { error: "That contract is already complete.", status: 409 };
	}
	const store = db.collection<StoredTrackedContracts>(TRACKED_CONTRACTS);
	for (let tries = 0; tries < 3; tries++) {
		const stored = await store.findOne({ _id: steamId });
		const kept = (Array.isArray(stored?.ids) ? stored.ids : []).filter(
			(id) => open.get(id) === true && id !== contractId
		);
		if (tracked && kept.length >= CONTRACT_TRACK_MAX) {
			return {
				error: `You can track ${CONTRACT_TRACK_MAX} contracts. Stop tracking one first.`,
				status: 409,
			};
		}
		const ids = tracked ? [...kept, contractId] : kept;
		if (!stored) {
			if (
				ids.length === 0 ||
				(await insertOnce(store, steamId, { changes: 1, ids, updatedAt: now }))
			) {
				return { tracked: ids };
			}
			continue;
		}
		const written = await store.updateOne(
			{ _id: steamId, changes: stored.changes },
			{ $set: { changes: whole(stored.changes) + 1, ids, updatedAt: now } }
		);
		if (written.matchedCount === 1) {
			return { tracked: ids };
		}
	}
	return { error: "Could not save that. Try again.", status: 409 };
}
