import {
	CONTRACT_ROTATION_STAR_REWARD,
	type ContractRotationAnswer,
	rotationPeriodKey,
	rotationResets,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { CONTRACT_PAYOUTS } from "./contract-payout-store";
import {
	contractAnswer,
	contractsOf,
	freeRerollLeft,
	freshBoard,
	readBoard,
	rerollItemsHeld,
	starDone,
} from "./contract-rotation-board";
import { countFinishedContracts } from "./contract-rotation-payouts";
import {
	CONTRACT_ROTATION,
	CONTRACT_ROTATION_MARKS,
} from "./contract-rotation-types";
import { readTrackedContracts, TRACKED_CONTRACTS } from "./contract-tracked";
import { Database } from "./services/database";

// Daily orders and weekly operations as the routes use them: the merc's
// rotation, and the indexes. The collections and their rows are described in
// contract-rotation-types.ts; rerolls are in contract-rotation-reroll.ts and
// sync progress in contract-rotation-sync.ts. Everything is exported from
// here too.

export { rerollRotationContract } from "./contract-rotation-reroll";
export { countRotationSync } from "./contract-rotation-sync";
export {
	CONTRACT_ROTATION,
	CONTRACT_ROTATION_MARKS,
	type RotationPayout,
	type RotationRefusal,
	type RotationSyncBoard,
	type RotationSyncContract,
	type RotationSyncNews,
	type RotationSyncReport,
	type StoredRotationBoard,
	type StoredRotationMark,
	type StoredRotationSwap,
} from "./contract-rotation-types";
export { trackContract } from "./contract-tracked";

/**
 * `GET /api/renown/contracts/rotation`. With no Steam id (a guest), the same
 * board with no progress, no rerolls, no free reroll or item count and no
 * count of finished contracts.
 */
export async function readRotation(
	db: Db,
	steamId: string | null,
	now: Date
): Promise<ContractRotationAnswer> {
	const resets = rotationResets(now.getTime());
	const dayKey = rotationPeriodKey("daily", now.getTime());
	const weekKey = rotationPeriodKey("weekly", now.getTime());
	if (!steamId) {
		const daily = freshBoard("", "daily", dayKey, now);
		const weekly = freshBoard("", "weekly", weekKey, now);
		return {
			daily: {
				contracts: contractsOf(daily).map((entry) =>
					contractAnswer(entry, null)
				),
				rerollsLeft: 0,
				resetsAt: resets.daily,
			},
			weekly: {
				bonus: {
					completed: false,
					reward: { ...CONTRACT_ROTATION_STAR_REWARD },
				},
				contracts: contractsOf(weekly).map((entry) =>
					contractAnswer(entry, null)
				),
				resetsAt: resets.weekly,
			},
		};
	}
	const [daily, weekly, items, finished, tracked] = await Promise.all([
		readBoard(db, steamId, "daily", dayKey, now),
		readBoard(db, steamId, "weekly", weekKey, now),
		rerollItemsHeld(db, steamId),
		countFinishedContracts(db, steamId),
		readTrackedContracts(db, steamId),
	]);
	const free = freeRerollLeft(daily);
	return {
		daily: {
			contracts: contractsOf(daily).map((entry) =>
				contractAnswer(entry, daily, tracked)
			),
			freeReroll: free,
			rerollItems: items,
			rerollsLeft: (free ? 1 : 0) + items,
			resetsAt: resets.daily,
		},
		finished,
		weekly: {
			bonus: {
				completed: starDone(weekly),
				reward: { ...CONTRACT_ROTATION_STAR_REWARD },
			},
			contracts: contractsOf(weekly).map((entry) =>
				contractAnswer(entry, weekly, tracked)
			),
			resetsAt: resets.weekly,
		},
	};
}

/** Indexes for the rotation, created in the background at start. */
export const ensureContractRotationIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			// Boards only matter while their period runs; a month keeps the
			// last weeks for support questions.
			await db
				.collection(CONTRACT_ROTATION)
				.createIndex({ createdAt: 1 }, { expireAfterSeconds: 35 * 86_400 });
			await db
				.collection(CONTRACT_PAYOUTS)
				.createIndex({ announcedAt: 1, source: 1, steamId: 1 });
			// The longest contract runs a week: a list left alone is all old ids.
			await db
				.collection(TRACKED_CONTRACTS)
				.createIndex({ updatedAt: 1 }, { expireAfterSeconds: 35 * 86_400 });
			// A merc's finished contracts, counted on every read of the board.
			await db
				.collection(CONTRACT_PAYOUTS)
				.createIndex({ steamId: 1, contractId: 1 });
			return db
				.collection(CONTRACT_ROTATION_MARKS)
				.createIndex({ updatedAt: 1 }, { expireAfterSeconds: 90 * 86_400 });
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning(
					"Renown could not create the contract rotation indexes"
				)
			),
			Effect.orElseSucceed(() => "")
		);
});
