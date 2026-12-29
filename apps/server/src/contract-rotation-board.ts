import {
	CONTRACT_ROTATION_FREE_REROLLS,
	type ContractRotationContractAnswer,
	type ContractRotationEntry,
	type ContractRotationKind,
	DUTY_REROLLS_CEILING,
	rotationBoard,
	rotationContract,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	CONTRACT_ROTATION,
	type StoredRotationBoard,
} from "./contract-rotation-types";
import { DAILY_DUTY, type StoredDailyDuty } from "./daily-duty-store";
import { insertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";

// A merc's rotation board for one period (see contract-rotation-types.ts):
// reading and storing it, and what it says about each contract on it.

function validDate(value: unknown): Date | null {
	return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null;
}

function boardId(
	steamId: string,
	kind: ContractRotationKind,
	periodKey: string
) {
	return `${steamId}:${kind}:${periodKey}`;
}

/** The period's own board, before the merc has rerolled or played. */
export function freshBoard(
	steamId: string,
	kind: ContractRotationKind,
	periodKey: string,
	now: Date
): StoredRotationBoard {
	return {
		_id: boardId(steamId, kind, periodKey),
		board: rotationBoard(kind, periodKey),
		completedAt: {},
		createdAt: now,
		freeRerollUsed: false,
		kind,
		periodKey,
		progress: {},
		rerolls: 0,
		starAt: null,
		steamId,
		swaps: [],
		updatedAt: now,
	};
}

/** The stored board, or the period's own board when the merc has none yet. */
export async function readBoard(
	db: Db,
	steamId: string,
	kind: ContractRotationKind,
	periodKey: string,
	now: Date
): Promise<StoredRotationBoard> {
	const stored = await db
		.collection<StoredRotationBoard>(CONTRACT_ROTATION)
		.findOne({ _id: boardId(steamId, kind, periodKey) });
	return stored && Array.isArray(stored.board)
		? stored
		: freshBoard(steamId, kind, periodKey, now);
}

/** Makes sure the merc's board for a period is stored, then reads it. */
export async function ensureBoard(
	db: Db,
	steamId: string,
	kind: ContractRotationKind,
	periodKey: string,
	now: Date
): Promise<StoredRotationBoard> {
	const { _id, ...fields } = freshBoard(steamId, kind, periodKey, now);
	const boards = db.collection<StoredRotationBoard>(CONTRACT_ROTATION);
	await insertOnce(boards, _id, fields);
	return (
		(await boards.findOne({ _id })) ?? freshBoard(steamId, kind, periodKey, now)
	);
}

export function progressOf(
	stored: StoredRotationBoard,
	contract: ContractRotationEntry
) {
	return Math.min(whole(stored.progress?.[contract.id]), contract.goal);
}

export function finishedAt(
	stored: StoredRotationBoard,
	contract: ContractRotationEntry
): Date | null {
	return validDate(stored.completedAt?.[contract.id]);
}

export function contractsOf(
	stored: StoredRotationBoard
): ContractRotationEntry[] {
	return stored.board.flatMap((id) => {
		const contract = rotationContract(id);
		return contract ? [contract] : [];
	});
}

/** Not finished, and not at its goal waiting to be paid. */
export function stillOpen(
	stored: StoredRotationBoard,
	contract: ContractRotationEntry
): boolean {
	return (
		!finishedAt(stored, contract) &&
		progressOf(stored, contract) < contract.goal
	);
}

/** One contract as `GET /api/renown/contracts/rotation` answers it. */
export function contractAnswer(
	contract: ContractRotationEntry,
	stored: StoredRotationBoard | null,
	tracked?: ReadonlySet<string>
): ContractRotationContractAnswer {
	const done = stored ? finishedAt(stored, contract) : null;
	return {
		...(done ? { completedAt: done.toISOString() } : {}),
		description: contract.description,
		goal: contract.goal,
		id: contract.id,
		...(contract.mapId ? { mapId: contract.mapId } : {}),
		...(contract.missionId ? { missionId: contract.missionId } : {}),
		progress: stored ? progressOf(stored, contract) : 0,
		reward: { ...contract.reward },
		statKey: contract.statKey,
		title: contract.title,
		...(stored && tracked?.has(contract.id) && stillOpen(stored, contract)
			? { tracked: true }
			: {}),
	};
}

export function starDone(stored: StoredRotationBoard): boolean {
	return validDate(stored.starAt) !== null;
}

/** Contract Rerolls the merc holds (daily duty). One an attempt left held
 *  counts too: the next reroll gives it back first. */
export async function rerollItemsHeld(
	db: Db,
	steamId: string
): Promise<number> {
	const duty = await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.findOne({ _id: steamId });
	// The pocket itself holds at most Admin's cap (tunables dailyDuty.maxRerolls).
	return Math.min(
		whole(duty?.rerolls) + (duty?.rerollHolds?.length ?? 0),
		DUTY_REROLLS_CEILING
	);
}

export function freeRerollLeft(daily: StoredRotationBoard): boolean {
	return CONTRACT_ROTATION_FREE_REROLLS > 0 && daily.freeRerollUsed !== true;
}
