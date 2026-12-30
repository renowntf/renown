import {
	type PlaylistState,
	ROTATION_CLEAR_KIND,
	rotationClearKey,
	rotationClearRound,
	rotationClearXp,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	CONTRACT_PAYOUT_XP_CAP,
	type ContractPayout,
} from "./contract-payout-store";
import { announceOnce, insertOnce, type RewardTaker } from "./lib/mongo-once";
import { Database } from "./services/database";

// Rotation clears (rules in game-data rotation-clears.ts): a mission back in
// rotation pays its clear XP again, once per merc, mission and round.
//
// `renown_rotation_clears` holds one document per merc, entry and round,
// keyed steamId:entryId:roundKey. A won run strikes it; any later sync of
// that merc hands it to the game server that syncs, which pays it like
// contract XP. A payout that found no room in one answer goes with the next.

export const ROTATION_CLEARS = "renown_rotation_clears";

export interface StoredRotationClear {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	entryId: string;
	missionId: string;
	playlistId: string;
	roundKey: string;
	steamId: string;
	struckAt: Date;
	title: string;
	xp: number;
}

/** A clear payout as a sync answer's `contractXp` carries it. */
export interface RotationClearPayout extends ContractPayout {
	kind: typeof ROTATION_CLEAR_KIND;
}

export interface WonRun {
	missionId: string;
	playlistId: string | null | undefined;
	runId: string;
	serverId: string;
	steamId: string;
}

/** When the API first heard of a merc's run; null without a row of it. */
async function runFirstSeenAt(db: Db, run: WonRun): Promise<Date | null> {
	const row = await db
		.collection<{ firstSeenAt?: unknown }>("renown_run_sessions")
		.findOne({
			runId: run.runId,
			serverId: run.serverId,
			steamId: run.steamId,
		});
	return row?.firstSeenAt instanceof Date ? row.firstSeenAt : null;
}

/**
 * Keeps the clear of a won run for its round: the one running now, or, when
 * the mission rotated out while the squad played, the one the run began in.
 * True when this run is the merc's first clear of the mission in the round;
 * false for a repeat, a mission out of rotation or a playlist with nothing
 * to clear. `statesAt` answers the playlists at a time.
 */
export async function strikeRotationClear(
	db: Db,
	run: WonRun,
	statesAt: (at: Date) => readonly PlaylistState[],
	now: Date
): Promise<boolean> {
	const roundAt = (at: Date) =>
		rotationClearRound(statesAt(at), run.playlistId, run.missionId);
	let round = roundAt(now);
	if (!round) {
		const began = await runFirstSeenAt(db, run);
		round = began && roundAt(began);
	}
	if (!round) {
		return false;
	}
	const xp = Math.min(CONTRACT_PAYOUT_XP_CAP, rotationClearXp(round.entry));
	if (xp <= 0) {
		return false;
	}
	return await insertOnce(
		db.collection<StoredRotationClear>(ROTATION_CLEARS),
		rotationClearKey(run.steamId, round.entry.id, round.roundKey),
		{
			announcedAt: null,
			announcedBy: null,
			entryId: round.entry.id,
			missionId: run.missionId,
			playlistId: round.entry.id.slice(0, round.entry.id.indexOf(":")),
			roundKey: round.roundKey,
			steamId: run.steamId,
			struckAt: now,
			title: round.entry.title,
			xp,
		}
	);
}

/**
 * Hands out the merc's clears no game server has paid yet, at most `room`
 * of them. Only the call that marks one announced gets it.
 */
export async function announceRotationClears(
	db: Db,
	merc: RewardTaker,
	room: number,
	now: Date
): Promise<RotationClearPayout[]> {
	if (room <= 0) {
		return [];
	}
	const collection = db.collection<StoredRotationClear>(ROTATION_CLEARS);
	const waiting = await collection
		.find({ announcedAt: null, steamId: merc.steamId })
		.sort({ struckAt: 1 })
		.limit(room)
		.toArray();
	const payouts: RotationClearPayout[] = [];
	for (const clear of waiting) {
		if (await announceOnce(collection, clear._id, now, merc)) {
			payouts.push({
				id: clear.entryId,
				kind: ROTATION_CLEAR_KIND,
				period: clear.roundKey,
				title: clear.title,
				xp: clear.xp,
			});
		}
	}
	return payouts;
}

/** Index for the merc's waiting clears, created in the background at start. */
export const ensureRotationClearIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) =>
			db
				.collection(ROTATION_CLEARS)
				.createIndex({ steamId: 1, announcedAt: 1, struckAt: 1 })
		)
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the rotation clear index")
			),
			Effect.orElseSucceed(() => "")
		);
});
