import {
	bankHeads,
	currentHeadId,
	type HeadBanked,
	type HeadBackpack,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { CREDIT_MAX_BARS, creditBars } from "./bar-store";
import { barsReady } from "./bars-ready";
import { insertOnce } from "./lib/mongo-once";

// Robot heads on the API: each merc's backpack, and banking a run's sack
// into it (rules in game-data robot-heads.ts, docs in robot-heads.mdx).
//
// - `renown_head_backpacks` keeps one backpack per merc, keyed by Steam id: the
//   heads per kind (`stacks`), every head ever banked (`collected`), the
//   bars melted from heads past a cap (`meltedBars`), a `version` that
//   every bank moves on, and `banked`, the newest bank keys.
// - `renown_head_banks` keeps one receipt per merc and run, keyed
//   `<steamId>:<runId>`: what the sack came to and whether it is applied.
//
// A sync can come again (a retry, a later sync with the same sack), so a
// run's sack banks once per merc:
//   1. the receipt is inserted once;
//   2. the result is worked out from the backpack as read, and kept on the
//      receipt as `pending`;
//   3. the backpack is written only while its version is the one read and the
//      key is not in `banked`, adding the key in the same write; a lost race
//      reads again;
//   4. the receipt is marked applied with the result.
// A replay finds the receipt applied and answers it. A replay after a crash
// between 3 and 4 finds the key in `banked` and applies the pending result.
// Melted bars go to the bar wallet keyed heads:<runId>, which counts them
// once too, and the result is kept on the merc's row of the run.

export const HEAD_BACKPACKS = "renown_head_backpacks";
export const HEAD_BANKS = "renown_head_banks";
const RUN_SESSIONS = "renown_run_sessions";
const STEAM_ID = /^\d{17}$/;
/** Bank keys the backpack keeps; it is trimmed back to half past this. */
const BANKED_KEEP = 256;
/** Tries at step 3 before giving up for this sync; the next one banks it. */
const BANK_TRIES = 5;

export interface StoredBackpack {
	_id: string;
	banked: string[];
	collected: number;
	createdAt: Date;
	meltedBars: number;
	stacks: { count: number; headId: string }[];
	steamId: string;
	/** The steps of trades that are done (trading/swap-steps.ts); missing
	 *  before the first trade with heads. */
	tradeSteps?: string[];
	updatedAt: Date;
	version: number;
}

interface BankResult {
	bars: number;
	heads: HeadBanked[];
}

interface StoredBank {
	_id: string;
	applied: boolean;
	at: Date;
	bars: number;
	heads: HeadBanked[];
	pending: BankResult | null;
	runId: string;
	serverId: string;
	steamId: string;
}

/** What a run's sack came to, as the sync answers it. */
export interface BankedSack {
	/** Australium bars from heads past a cap. */
	bars: number;
	heads: readonly HeadBanked[];
	runId: string;
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: 0;
}

/** A backpack's heads by id. A stack kept under an old id counts with the
 * stack of the head it is now, so every write keeps them as one. */
export function backpackRecord(
	backpack: StoredBackpack | null
): Record<string, number> {
	const record: Record<string, number> = {};
	for (const stack of Array.isArray(backpack?.stacks) ? backpack.stacks : []) {
		if (typeof stack?.headId === "string") {
			const headId = currentHeadId(stack.headId);
			record[headId] = (record[headId] ?? 0) + whole(stack.count);
		}
	}
	return record;
}

/** Heads by id as a backpack keeps them. */
export function stacksOfRecord(
	heads: Readonly<Record<string, number>>
): StoredBackpack["stacks"] {
	return Object.entries(heads)
		.filter(([, count]) => count > 0)
		.map(([headId, count]) => ({ count, headId }));
}

/** Makes the merc's backpack if there is none yet. */
export async function ensureBackpack(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	await insertOnce(db.collection<StoredBackpack>(HEAD_BACKPACKS), steamId, {
		banked: [],
		collected: 0,
		createdAt: now,
		meltedBars: 0,
		stacks: [],
		steamId,
		updatedAt: now,
		version: 0,
	});
}

/** The merc's backpack in the GET /api/renown/heads shape. */
export async function readHeadBackpack(
	db: Db,
	steamId: string
): Promise<HeadBackpack> {
	const backpack = await db
		.collection<StoredBackpack>(HEAD_BACKPACKS)
		.findOne({ _id: steamId });
	return {
		collected: whole(backpack?.collected),
		meltedBars: whole(backpack?.meltedBars),
		stacks: stacksOfRecord(backpackRecord(backpack ?? null)),
	};
}

/** Keeps the newest bank keys only. A lost race leaves them for next time. */
async function trimBanked(db: Db, backpack: StoredBackpack): Promise<void> {
	if (backpack.banked.length <= BANKED_KEEP) {
		return;
	}
	await db
		.collection<StoredBackpack>(HEAD_BACKPACKS)
		.updateOne(
			{ _id: backpack._id, version: backpack.version },
			{ $set: { banked: backpack.banked.slice(-BANKED_KEEP / 2) } }
		);
}

/** Steps 2 and 3: puts the sack in the backpack once. */
async function applyToBackpack(
	db: Db,
	steamId: string,
	bankId: string,
	sack: Readonly<Record<string, number>>,
	now: Date
): Promise<void> {
	const backpacks = db.collection<StoredBackpack>(HEAD_BACKPACKS);
	const banks = db.collection<StoredBank>(HEAD_BANKS);
	await ensureBackpack(db, steamId, now);
	for (let attempt = 0; attempt < BANK_TRIES; attempt++) {
		const backpack = await backpacks.findOne({ _id: steamId });
		if (!backpack) {
			return;
		}
		const banked = Array.isArray(backpack.banked) ? backpack.banked : [];
		if (banked.includes(bankId)) {
			return;
		}
		const version = whole(backpack.version);
		const result = bankHeads(backpackRecord(backpack), sack);
		const pending: BankResult = {
			bars: result.bars,
			heads: [...result.heads],
		};
		await banks.updateOne(
			{ _id: bankId, applied: false },
			{ $set: { pending } }
		);
		const collected = result.heads.reduce((sum, head) => sum + head.count, 0);
		const written = await backpacks.updateOne(
			{ _id: steamId, banked: { $ne: bankId }, version },
			{
				$addToSet: { banked: bankId },
				$inc: { collected, meltedBars: result.bars },
				$set: {
					stacks: stacksOfRecord(result.backpack),
					updatedAt: now,
					version: version + 1,
				},
			}
		);
		if (written.modifiedCount === 1) {
			await trimBanked(db, {
				...backpack,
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
 * server keeps the sack and sends it again). Null with nothing written while
 * the wallets are held (bars-ready.ts): a receipt the migration has not moved
 * yet would settle as 0 bars.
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
	if (!(STEAM_ID.test(steamId) && barsReady())) {
		return null;
	}
	const banks = db.collection<StoredBank>(HEAD_BANKS);
	const bankId = `${steamId}:${runId}`;
	await insertOnce(banks, bankId, {
		applied: false,
		at: now,
		bars: 0,
		heads: [],
		pending: null,
		runId,
		serverId,
		steamId,
	});
	let receipt = await banks.findOne({ _id: bankId });
	if (receipt && receipt.applied !== true) {
		await applyToBackpack(db, steamId, bankId, sack, now);
		const backpack = await db
			.collection<StoredBackpack>(HEAD_BACKPACKS)
			.findOne({ _id: steamId });
		receipt = await banks.findOne({ _id: bankId });
		if (!(backpack?.banked?.includes(bankId) && receipt?.pending)) {
			return null;
		}
		await banks.updateOne(
			{ _id: bankId },
			{
				$set: {
					applied: true,
					bars: receipt.pending.bars,
					heads: receipt.pending.heads,
				},
			}
		);
		receipt = await banks.findOne({ _id: bankId });
	}
	if (!receipt?.applied) {
		return null;
	}
	const heads = Array.isArray(receipt.heads) ? receipt.heads : [];
	const bars = whole(receipt.bars);
	await settleBank(db, receipt, heads, bars, now);
	return { bars, heads, runId };
}

/** The melted bars to the wallet and the heads to the run's row, each once. */
async function settleBank(
	db: Db,
	receipt: StoredBank,
	heads: readonly HeadBanked[],
	bars: number,
	now: Date
): Promise<void> {
	if (bars > 0) {
		await creditBars(
			db,
			receipt.steamId,
			Math.min(bars, CREDIT_MAX_BARS),
			"Robot heads melted down past the backpack's cap",
			`heads:${receipt.runId}`,
			now
		);
	}
	await db.collection(RUN_SESSIONS).updateOne(
		{
			runId: receipt.runId,
			serverId: receipt.serverId,
			steamId: receipt.steamId,
		},
		{ $set: { heads } }
	);
}
