import { getCasualProgression } from "@renown/game-data";
import type { Db } from "mongodb";

import { nonNegativeNumber } from "./domain";

// What the friends list knows of each friend from Renown's own records:
// the runs the player and the friend played together (both had a row in
// `renown_run_sessions` for the same run on the same game server) and the
// friend's career level from their latest game server report. Nothing here
// asks Steam; Steam has no "played with" list for other games' servers.

const RUN_SESSIONS = "renown_run_sessions";
const SERVER_PROGRESS = "renown_server_progress";

/** The player's latest runs that count for "played together". */
export const TOGETHER_RUNS = 300;
/** Most progress rows read per friend (one per game server they played on). */
const PROGRESS_ROWS_PER_FRIEND = 8;

export interface FriendHistory {
	/** When the latest run together was reported (ISO), null with none. */
	lastPlayedAt: string | null;
	/** Career level from the latest report, null when no game server has
	 * reported the friend. */
	level: number | null;
	/** Runs played together among the player's latest `TOGETHER_RUNS`. */
	playedTogether: number;
}

interface SessionRow {
	runId?: unknown;
	serverId?: unknown;
	steamId?: unknown;
	syncedAt?: unknown;
}

interface ProgressRow {
	steamId?: unknown;
	syncedAt?: unknown;
	xp?: { career?: unknown } | null;
}

function runKey(row: SessionRow): string | null {
	return typeof row.runId === "string" && typeof row.serverId === "string"
		? `${row.serverId}\u0000${row.runId}`
		: null;
}

function timeOf(value: unknown): number {
	return value instanceof Date ? value.getTime() : 0;
}

/**
 * Per friend: how many of the player's latest runs they were in, and when
 * the latest of those was reported (ms, 0 when unknown).
 */
export async function readPlayedTogether(
	db: Db,
	steamId: string,
	friendIds: readonly string[]
): Promise<Map<string, { count: number; lastAt: number }>> {
	const together = new Map<string, { count: number; lastAt: number }>();
	if (friendIds.length === 0) {
		return together;
	}
	const mine = await db
		.collection<SessionRow>(RUN_SESSIONS)
		.find({ steamId }, { projection: { runId: 1, serverId: 1, syncedAt: 1 } })
		.sort({ syncedAt: -1 })
		.limit(TOGETHER_RUNS)
		.toArray();
	const myRuns = new Map<string, number>();
	for (const row of mine) {
		const key = runKey(row);
		if (key) {
			myRuns.set(key, Math.max(myRuns.get(key) ?? 0, timeOf(row.syncedAt)));
		}
	}
	if (myRuns.size === 0) {
		return together;
	}
	const runIds = [
		...new Set(mine.flatMap((row) => (runKey(row) ? [row.runId] : []))),
	];
	const theirs = await db
		.collection<SessionRow>(RUN_SESSIONS)
		.find(
			{ runId: { $in: runIds }, steamId: { $in: [...friendIds] } },
			{ projection: { runId: 1, serverId: 1, steamId: 1, syncedAt: 1 } }
		)
		.limit(TOGETHER_RUNS * 16)
		.toArray();
	const counted = new Set<string>();
	for (const row of theirs) {
		const key = runKey(row);
		const mineAt = key === null ? undefined : myRuns.get(key);
		if (mineAt === undefined || typeof row.steamId !== "string") {
			continue;
		}
		// One run counts once per friend, whatever rows it has.
		const once = `${row.steamId}\u0000${key}`;
		if (counted.has(once)) {
			continue;
		}
		counted.add(once);
		const last = Math.max(mineAt, timeOf(row.syncedAt));
		const entry = together.get(row.steamId) ?? { count: 0, lastAt: 0 };
		together.set(row.steamId, {
			count: entry.count + 1,
			lastAt: Math.max(entry.lastAt, last),
		});
	}
	return together;
}

/** Each friend's career level from their newest game server report. */
export async function readCareerLevels(
	db: Db,
	ids: readonly string[]
): Promise<Map<string, number>> {
	const levels = new Map<string, number>();
	if (ids.length === 0) {
		return levels;
	}
	const rows = await db
		.collection<ProgressRow>(SERVER_PROGRESS)
		.find(
			{ steamId: { $in: [...ids] } },
			{ projection: { steamId: 1, syncedAt: 1, "xp.career": 1 } }
		)
		.sort({ syncedAt: -1 })
		.limit(ids.length * PROGRESS_ROWS_PER_FRIEND)
		.toArray();
	for (const row of rows) {
		// Newest first: the first row of a merc is their latest report.
		if (typeof row.steamId !== "string" || levels.has(row.steamId)) {
			continue;
		}
		levels.set(
			row.steamId,
			getCasualProgression(nonNegativeNumber(row.xp?.career)).level
		);
	}
	return levels;
}

/** Level and runs together for every listed friend. */
export async function readFriendHistory(
	db: Db,
	steamId: string,
	friendIds: readonly string[]
): Promise<Map<string, FriendHistory>> {
	const [together, levels] = await Promise.all([
		readPlayedTogether(db, steamId, friendIds),
		readCareerLevels(db, friendIds),
	]);
	const history = new Map<string, FriendHistory>();
	for (const id of friendIds) {
		const runs = together.get(id);
		history.set(id, {
			lastPlayedAt:
				runs && runs.lastAt > 0 ? new Date(runs.lastAt).toISOString() : null,
			level: levels.get(id) ?? null,
			playedTogether: runs?.count ?? 0,
		});
	}
	return history;
}
