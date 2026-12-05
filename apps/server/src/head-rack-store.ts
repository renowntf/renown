import {
	bankHeads,
	type HeadBanked,
	type HeadRack,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";
import { CREDIT_MAX_SCRAP, creditMetal } from "./metal-store";

// Robot heads on the API: each merc's head rack, and banking a run's sack
// into it (rules in game-data robot-heads.ts, docs in robot-heads.mdx).
//
// - `renown_head_racks` keeps one rack per merc, keyed by Steam id: the
//   heads per kind (`stacks`), every head ever banked (`collected`), the
//   scrap melted from heads past a cap (`meltedScrap`), a `version` that
//   every bank moves on, and `banked`, the newest bank keys.
// - `renown_head_banks` keeps one receipt per merc and run, keyed
//   `<steamId>:<runId>`: what the sack came to and whether it is applied.
//
// A sync can come again (a retry, a later sync with the same sack), so a
// run's sack banks once per merc:
//   1. the receipt is inserted once;
//   2. the result is worked out from the rack as read, and kept on the
//      receipt as `pending`;
//   3. the rack is written only while its version is the one read and the
//      key is not in `banked`, adding the key in the same write; a lost race
//      reads again;
//   4. the receipt is marked applied with the result.
// A replay finds the receipt applied and answers it. A replay after a crash
// between 3 and 4 finds the key in `banked` and applies the pending result.
// Melted scrap goes to the metal wallet keyed heads:<runId>, which counts it
// once too, and the result is kept on the merc's row of the run.

export const HEAD_RACKS = "renown_head_racks";
export const HEAD_BANKS = "renown_head_banks";
const RUN_SESSIONS = "renown_run_sessions";
const STEAM_ID = /^\d{17}$/;
/** Bank keys the rack keeps; it is trimmed back to half past this. */
const BANKED_KEEP = 256;
/** Tries at step 3 before giving up for this sync; the next one banks it. */
const BANK_TRIES = 5;

interface StoredRack {
	_id: string;
	banked: string[];
	collected: number;
	createdAt: Date;
	meltedScrap: number;
	stacks: { count: number; headId: string }[];
	steamId: string;
	updatedAt: Date;
	version: number;
}

interface BankResult {
	heads: HeadBanked[];
	scrap: number;
}

interface StoredBank {
	_id: string;
	applied: boolean;
	at: Date;
	heads: HeadBanked[];
	pending: BankResult | null;
	runId: string;
	scrap: number;
	serverId: string;
	steamId: string;
}

/** What a run's sack came to, as the sync answers it. */
export interface BankedSack {
	heads: readonly HeadBanked[];
	runId: string;
	/** Scrap metal from heads past a cap. */
	scrap: number;
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: 0;
}

function rackRecord(rack: StoredRack | null): Record<string, number> {
	const record: Record<string, number> = {};
	for (const stack of Array.isArray(rack?.stacks) ? rack.stacks : []) {
		if (typeof stack?.headId === "string") {
			record[stack.headId] = whole(stack.count);
		}
	}
	return record;
}

/** The merc's rack in the GET /api/renown/heads shape. */
export async function readHeadRack(db: Db, steamId: string): Promise<HeadRack> {
	const rack = await db
		.collection<StoredRack>(HEAD_RACKS)
		.findOne({ _id: steamId });
	return {
		collected: whole(rack?.collected),
		meltedScrap: whole(rack?.meltedScrap),
		stacks: Object.entries(rackRecord(rack ?? null))
			.filter(([, count]) => count > 0)
			.map(([headId, count]) => ({ count, headId })),
	};
}

/** Keeps the newest bank keys only. A lost race leaves them for next time. */
async function trimBanked(db: Db, rack: StoredRack): Promise<void> {
	if (rack.banked.length <= BANKED_KEEP) {
		return;
	}
	await db.collection<StoredRack>(HEAD_RACKS).updateOne(
		{ _id: rack._id, version: rack.version },
		{ $set: { banked: rack.banked.slice(-BANKED_KEEP / 2) } }
	);
}

/** Steps 2 and 3: puts the sack on the rack once. */
async function applyToRack(
	db: Db,
	steamId: string,
	bankId: string,
	sack: Readonly<Record<string, number>>,
	now: Date
): Promise<void> {
	const racks = db.collection<StoredRack>(HEAD_RACKS);
	const banks = db.collection<StoredBank>(HEAD_BANKS);
	await insertOnce(racks, steamId, {
		banked: [],
		collected: 0,
		createdAt: now,
		meltedScrap: 0,
		stacks: [],
		steamId,
		updatedAt: now,
		version: 0,
	});
	for (let attempt = 0; attempt < BANK_TRIES; attempt++) {
		const rack = await racks.findOne({ _id: steamId });
		if (!rack) {
			return;
		}
		const banked = Array.isArray(rack.banked) ? rack.banked : [];
		if (banked.includes(bankId)) {
			return;
		}
		const version = whole(rack.version);
		const result = bankHeads(rackRecord(rack), sack);
		const pending: BankResult = { heads: [...result.heads], scrap: result.scrap };
		await banks.updateOne(
			{ _id: bankId, applied: false },
			{ $set: { pending } }
		);
		const collected = result.heads.reduce((sum, head) => sum + head.count, 0);
		const written = await racks.updateOne(
			{ _id: steamId, banked: { $ne: bankId }, version },
			{
				$addToSet: { banked: bankId },
				$inc: { collected, meltedScrap: result.scrap },
				$set: {
					stacks: Object.entries(result.rack)
						.filter(([, count]) => count > 0)
						.map(([headId, count]) => ({ count, headId })),
					updatedAt: now,
					version: version + 1,
				},
			}
		);
		if (written.modifiedCount === 1) {
			await trimBanked(db, {
				...rack,
				banked: [...banked, bankId],
				version: version + 1,
			});
			return;
		}
	}
}

/**
 * Banks one merc's sack of one run, once however often it is sent. Answers
 * what it came to, or null when it could not be settled this time (the game
 * server keeps the sack and sends it again).
 */
export async function bankRunHeads(
	db: Db,
	input: {
		now: Date;
		runId: string;
		sack: Readonly<Record<string, number>>;
		serverId: string;
		steamId: string;
	}
): Promise<BankedSack | null> {
	const { now, runId, sack, serverId, steamId } = input;
	if (!STEAM_ID.test(steamId)) {
		return null;
	}
	const banks = db.collection<StoredBank>(HEAD_BANKS);
	const bankId = `${steamId}:${runId}`;
	await insertOnce(banks, bankId, {
		applied: false,
		at: now,
		heads: [],
		pending: null,
		runId,
		scrap: 0,
		serverId,
		steamId,
	});
	let receipt = await banks.findOne({ _id: bankId });
	if (receipt && receipt.applied !== true) {
		await applyToRack(db, steamId, bankId, sack, now);
		const rack = await db
			.collection<StoredRack>(HEAD_RACKS)
			.findOne({ _id: steamId });
		receipt = await banks.findOne({ _id: bankId });
		if (!(rack?.banked?.includes(bankId) && receipt?.pending)) {
			return null;
		}
		await banks.updateOne(
			{ _id: bankId },
			{
				$set: {
					applied: true,
					heads: receipt.pending.heads,
					scrap: receipt.pending.scrap,
				},
			}
		);
		receipt = await banks.findOne({ _id: bankId });
	}
	if (!receipt?.applied) {
		return null;
	}
	const heads = Array.isArray(receipt.heads) ? receipt.heads : [];
	const scrap = whole(receipt.scrap);
	await settleBank(db, receipt, heads, scrap, now);
	return { heads, runId, scrap };
}

/** The melted scrap to the wallet and the heads to the run's row, each once. */
async function settleBank(
	db: Db,
	receipt: StoredBank,
	heads: readonly HeadBanked[],
	scrap: number,
	now: Date
): Promise<void> {
	if (scrap > 0) {
		await creditMetal(
			db,
			receipt.steamId,
			Math.min(scrap, CREDIT_MAX_SCRAP),
			"Robot heads melted down past the rack's cap",
			`heads:${receipt.runId}`,
			now
		);
	}
	await db
		.collection(RUN_SESSIONS)
		.updateOne(
			{
				runId: receipt.runId,
				serverId: receipt.serverId,
				steamId: receipt.steamId,
			},
			{ $set: { heads } }
		);
}

