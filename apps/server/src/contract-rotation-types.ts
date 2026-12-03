import type { ContractRotationKind } from "@renown/game-data";

import type { ContractPayout } from "./contract-payout-store";

// Daily orders and weekly operations (rules in game-data contract-rotation.ts,
// shared with the site). The picks need no database; this keeps what is
// each merc's own:
//
// - `renown_contract_rotation`: one document per merc, kind and period
//   (steamId:daily:2026-11-30, steamId:weekly:2026-12-01). The board as it
//   stands after rerolls, progress and finish times per contract id, the
//   day's free reroll, and every swap made (so a reroll sent twice answers
//   the same swap and is paid once).
// - `renown_contract_rotation_marks`: one document per game server and merc,
//   the stats, map and mission of the last sync counted. Progress is what a
//   sync's stats grew by since that mark. A sync only counts when it moves
//   the mark on from the sequence it read, so a resent or stale sync counts
//   nothing.
// - Pay goes the contract payout way (contract-payout-store.ts): one payout
//   per merc, contract and period in `renown_contract_payouts`, handed to
//   the game server whose sync finished it, which pays the XP. Metal goes in
//   the ledger keyed order:<contract id>, so it is counted once.
// - Contract Rerolls are the daily duty's (`rerolls` in renown_daily_duty).
//   A reroll spends the day's free one first (daily orders only), then one
//   Contract Reroll. Each slot of the board can be rerolled once a period.
//
// This module holds the collections and their rows. The merc's board is
// read in contract-rotation-board.ts, rerolled in contract-rotation-reroll.ts,
// counted from syncs in contract-rotation-sync.ts and paid in
// contract-rotation-payouts.ts; contract-rotation-store.ts answers the routes.

export const CONTRACT_ROTATION = "renown_contract_rotation";
export const CONTRACT_ROTATION_MARKS = "renown_contract_rotation_marks";

export interface StoredRotationSwap {
	at: Date;
	from: string;
	paid: "free" | "item";
	slot: number;
	to: string;
}

export interface StoredRotationBoard {
	/** steamId:kind:periodKey */
	_id: string;
	/** Contract ids by slot, after rerolls. */
	board: string[];
	/** When each contract was finished, by contract id. */
	completedAt: Record<string, Date>;
	createdAt: Date;
	/** The day's free reroll is spent (daily orders only). */
	freeRerollUsed: boolean;
	kind: ContractRotationKind;
	periodKey: string;
	/** Progress by contract id. Never shown above the goal. */
	progress: Record<string, number>;
	/** Rerolls made this period; the next one's id is built from it. */
	rerolls: number;
	/** The weekly star was earned (weekly only). */
	starAt: Date | null;
	steamId: string;
	swaps: StoredRotationSwap[];
	updatedAt: Date;
}

export interface StoredRotationMark {
	/** serverId:steamId */
	_id: string;
	map: string;
	missionId: string | null;
	sequence: number;
	stats: Record<string, unknown>;
	updatedAt: Date;
}

/** A rotation payout as a sync answer's `contractXp` carries it. The first
 *  three fields are what every plugin reads. */
export interface RotationPayout extends ContractPayout {
	kind: "daily" | "weekly" | "star";
	metalScrap: number;
}

/** One contract as a game server shows it in the !renown menu. */
export interface RotationSyncContract {
	description: string;
	done: boolean;
	goal: number;
	id: string;
	metalScrap: number;
	progress: number;
	title: string;
	xp: number;
}

/** The `rotation` object of a sync answer: the merc's board right now. */
export interface RotationSyncBoard {
	daily: { contracts: RotationSyncContract[]; resetsAt: number };
	weekly: {
		contracts: RotationSyncContract[];
		resetsAt: number;
		star: { done: boolean; metalScrap: number; xp: number };
	};
}

export interface RotationSyncNews {
	board: RotationSyncBoard;
	payouts: RotationPayout[];
}

/** What one sync reports, as the rotation reads it. */
export interface RotationSyncReport {
	map: string;
	missionId: string | null;
	sequence: number;
	serverId: string;
	stats: Readonly<Record<string, unknown>>;
	steamId: string;
}

export type RotationRefusal = { error: string; status: 400 | 404 | 409 };
