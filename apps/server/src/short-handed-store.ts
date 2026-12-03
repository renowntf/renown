import {
	LEAVER_WINDOW_MS,
	leaverCooldownLine,
	leaverCooldownUntil,
	type SeatOpenReason,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";

// Short-handed runs (game-data short-handed.ts): the run a game server is in,
// as its heartbeat says, and the mercs who leave runs mid-way.
//
// `renown_leavers` keeps one record per merc, keyed by Steam ID: how many
// runs they left in all (`runsLeft`, for admins only) and their leaves of the
// last 24 hours, which close the queue for 10 minutes at the third. A game
// server reports a leave once the merc's reconnect grace ran out, or at once
// when AFK detection moved them to spectator. One run counts once per merc,
// so a report sent twice, or a merc who leaves the same run again, adds
// nothing.

export const LEAVERS = "renown_leavers";

/** Leaves kept per merc: enough for the 24-hour window. */
const LEAVES_KEPT = 20;

export interface StoredLeave {
	at: Date;
	/** `serverId:runId`: one run counts once. */
	key: string;
	reason: SeatOpenReason;
}

export interface StoredLeaver {
	/** The Steam ID. */
	_id: string;
	/** Set while the queue is closed to the merc. */
	cooldownUntil: Date | null;
	/** Leaves of the last 24 hours, oldest first. */
	leaves: StoredLeave[];
	/** Runs left mid-way in all. Admin view only. */
	runsLeft: number;
	updatedAt: Date;
}

/** One leave as a game server reports it. */
export interface LeaveReport {
	reason: SeatOpenReason;
	runId: string;
	serverId: string;
	steamId: string;
}

/**
 * The run fields of a heartbeat as they are stored. A report from an older
 * plugin has none, and its server counts as not in a run.
 */
export function heartbeatRunFields(heartbeat: {
	openRedSlots?: number;
	runInProgress?: boolean;
	wave?: number;
	waves?: number;
}): Pick<
	StoredServerHeartbeat,
	"openRedSlots" | "runInProgress" | "wave" | "waves"
> {
	const running = heartbeat.runInProgress === true;
	return {
		openRedSlots: running ? (heartbeat.openRedSlots ?? 0) : 0,
		runInProgress: running,
		wave: running ? (heartbeat.wave ?? null) : null,
		waves: running ? (heartbeat.waves ?? null) : null,
	};
}

/**
 * Counts a leave. Answers whether it counted (false for a run already
 * counted) and the merc's record after it.
 */
export async function recordLeave(
	db: Db,
	report: LeaveReport,
	now: number
): Promise<{ counted: boolean; leaver: StoredLeaver }> {
	const collection = db.collection<StoredLeaver>(LEAVERS);
	const key = `${report.serverId}:${report.runId}`;
	const before = await collection.findOne({ _id: report.steamId });
	const kept = (before?.leaves ?? []).filter(
		(leave) => now - leave.at.getTime() < LEAVER_WINDOW_MS
	);
	if (kept.some((leave) => leave.key === key)) {
		return {
			counted: false,
			leaver: before ?? emptyLeaver(report.steamId, now),
		};
	}
	const leaves = [
		...kept,
		{ at: new Date(now), key, reason: report.reason },
	].slice(-LEAVES_KEPT);
	const until = leaverCooldownUntil(
		leaves.map((leave) => leave.at.getTime()),
		now
	);
	const leaver: StoredLeaver = {
		_id: report.steamId,
		cooldownUntil: until === null ? null : new Date(until),
		leaves,
		runsLeft: (before?.runsLeft ?? 0) + 1,
		updatedAt: new Date(now),
	};
	await collection.updateOne(
		{ _id: report.steamId },
		{
			$set: {
				cooldownUntil: leaver.cooldownUntil,
				leaves: leaver.leaves,
				runsLeft: leaver.runsLeft,
				updatedAt: leaver.updatedAt,
			},
		},
		{ upsert: true }
	);
	return { counted: true, leaver };
}

function emptyLeaver(steamId: string, now: number): StoredLeaver {
	return {
		_id: steamId,
		cooldownUntil: null,
		leaves: [],
		runsLeft: 0,
		updatedAt: new Date(now),
	};
}

/**
 * Why these mercs cannot queue now, or null when they can. A party waits for
 * its member with the longest cooldown; `names` gives that member's name.
 */
export async function leaverQueueRefusal(
	db: Db,
	steamIds: readonly string[],
	now: number,
	names: ReadonlyMap<string, string> = new Map()
): Promise<string | null> {
	if (steamIds.length === 0) {
		return null;
	}
	const leavers = await db
		.collection<StoredLeaver>(LEAVERS)
		.find({ _id: { $in: [...steamIds] } })
		.limit(steamIds.length)
		.toArray();
	let worst: { steamId: string; until: number } | null = null;
	for (const leaver of leavers) {
		const until = leaver.cooldownUntil?.getTime() ?? 0;
		if (until > now && (!worst || until > worst.until)) {
			worst = { steamId: leaver._id, until };
		}
	}
	if (!worst) {
		return null;
	}
	const solo = steamIds.length === 1;
	return leaverCooldownLine(
		worst.until,
		now,
		solo ? null : (names.get(worst.steamId) ?? "A party member")
	);
}

/** The admin view: mercs who left runs, most recent first. */
export async function readLeavers(
	db: Db,
	now: number,
	limit = 100
): Promise<
	{
		cooldownUntil: string | null;
		lastLeftAt: string | null;
		leavesToday: number;
		runsLeft: number;
		steamId: string;
	}[]
> {
	const leavers = await db
		.collection<StoredLeaver>(LEAVERS)
		.find({})
		.sort({ updatedAt: -1 })
		.limit(limit)
		.toArray();
	return leavers.map((leaver) => {
		const today = leaver.leaves.filter(
			(leave) => now - leave.at.getTime() < LEAVER_WINDOW_MS
		);
		const until = leaver.cooldownUntil?.getTime() ?? 0;
		return {
			cooldownUntil: until > now ? new Date(until).toISOString() : null,
			lastLeftAt: leaver.leaves.at(-1)?.at.toISOString() ?? null,
			leavesToday: today.length,
			runsLeft: leaver.runsLeft,
			steamId: leaver._id,
		};
	});
}
