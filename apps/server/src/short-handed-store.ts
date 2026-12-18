import type { SeatOpenReason } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	emptyLeaver,
	forgiveOffence,
	LEAVERS,
	mercsOnServer,
	recordOffence,
	type StoredLeaver,
} from "./conduct-store";
import type { StoredServerHeartbeat } from "./domain";

// Short-handed runs (game-data short-handed.ts): the run a game server is in,
// as its heartbeat says, and the mercs who leave runs mid-way.
//
// A game server reports a leave once the merc's reconnect grace ran out, or
// at once when AFK detection moved them to spectator. One run counts once
// per merc, so a report sent twice, or a merc who leaves the same run again,
// adds nothing. A merc who leaves a server with no other merc on it let
// nobody down, and that costs nothing. Neither does a crash: TF2 timed the
// merc out, so their game or connection failed, not their will. A merc who
// comes back to the run they left gets the leave taken back. What a leave
// costs is in conduct-store.ts.

/** One leave as a game server reports it. */
export interface LeaveReport {
	reason: SeatOpenReason;
	runId: string;
	serverId: string;
	steamId: string;
}

/** The run a merc left, and came back to: a game server tells it. */
export type ReturnReport = Omit<LeaveReport, "reason">;

/** Key of a run left: the server and its run, so a run counts once. */
function runKey(report: ReturnReport): string {
	return `${report.serverId}:${report.runId}`;
}

/**
 * The run fields of a heartbeat as they are stored. A report from an older
 * plugin has none, and its server counts as not in a run. The plugin sets a
 * run up at every map start, before anyone joins, and reports it at wave 0:
 * until its first wave begins the server is free, so the queue can seat a
 * party there or take the empty server over for another playlist.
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
	const running =
		heartbeat.runInProgress === true &&
		(heartbeat.wave === undefined || heartbeat.wave >= 1);
	return {
		openRedSlots: running ? (heartbeat.openRedSlots ?? 0) : 0,
		runInProgress: running,
		wave: running ? (heartbeat.wave ?? null) : null,
		waves: running ? (heartbeat.waves ?? null) : null,
	};
}

/**
 * Counts a leave. Answers whether it counted (false for a run already
 * counted, or one nobody else was on) and the merc's record after it.
 */
export async function recordLeave(
	db: Db,
	report: LeaveReport,
	now: number
): Promise<{ counted: boolean; leaver: StoredLeaver }> {
	// The server reports the leave once the merc is gone or in spectator, so
	// the mercs on its teams are the others.
	const heartbeat =
		report.reason === "crash"
			? null
			: await db
					.collection<StoredServerHeartbeat>("renown_server_heartbeats")
					.findOne({ serverId: report.serverId });
	if (report.reason === "crash" || mercsOnServer(heartbeat, now) === 0) {
		const before = await db
			.collection<StoredLeaver>(LEAVERS)
			.findOne({ _id: report.steamId });
		return {
			counted: false,
			leaver: before ?? emptyLeaver(report.steamId, now),
		};
	}
	return await recordOffence(
		db,
		{ key: runKey(report), reason: report.reason, steamId: report.steamId },
		now
	);
}

/**
 * The merc is back in the run they left: the leave it cost is taken back.
 * Answers whether there was one, and the merc's record after it.
 */
export function forgiveLeave(
	db: Db,
	report: ReturnReport,
	now: number
): Promise<{ forgiven: boolean; leaver: StoredLeaver }> {
	return forgiveOffence(db, report.steamId, runKey(report), now);
}
