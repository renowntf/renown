import { getCasualProgression } from "@renown/game-data";
import type { Db } from "mongodb";

import { nonNegativeNumber } from "./domain";
import { latestProgressOf } from "./progress-reads";
import {
	PERSONAL_RUN_ID,
	type PersonalRun,
	personalRun,
	sharedTime,
} from "./run-together";

// What the friends list knows of each friend from Renown's own records:
// the runs the player and the friend played together (both had a row in
// `renown_run_sessions` for the same run on the same game server; where every
// merc has a run of their own, run-together.ts says which were together) and
// the friend's career level. Nothing here asks Steam; Steam has no "played with" list for other games' servers.

const RUN_SESSIONS = "renown_run_sessions";

/** The player's latest runs that count for "played together". */
export const TOGETHER_RUNS = 300;

export interface FriendHistory {
	/** When the latest run together was reported (ISO), null with none. */
	lastPlayedAt: string | null;
	/** Career level, null for a friend with no XP and no game. */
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

/** The key of a run the squad shares; null for a merc's own run. */
function runKey(row: SessionRow): string | null {
	return typeof row.runId === "string" &&
		typeof row.serverId === "string" &&
		!PERSONAL_RUN_ID.test(row.runId)
		? `${row.serverId}\u0000${row.runId}`
		: null;
}

function timeOf(value: unknown): number {
	return value instanceof Date ? value.getTime() : 0;
}

type Together = Map<string, { count: number; lastAt: number }>;

function addRun(together: Together, steamId: string, at: number): void {
	const entry = together.get(steamId) ?? { count: 0, lastAt: 0 };
	together.set(steamId, {
		count: entry.count + 1,
		lastAt: Math.max(entry.lastAt, at),
	});
}

/** The personal runs among these rows, per game server. */
function personalRuns(rows: readonly SessionRow[]): Map<string, PersonalRun[]> {
	const byServer = new Map<string, PersonalRun[]>();
	for (const row of rows) {
		const run = personalRun(row.runId, timeOf(row.syncedAt));
		if (run && typeof row.serverId === "string") {
			byServer.set(row.serverId, [...(byServer.get(row.serverId) ?? []), run]);
		}
	}
	return byServer;
}

/** Adds the player's personal runs a friend was in, each once per friend. */
async function addPersonalRuns(
	db: Db,
	together: Together,
	mine: readonly SessionRow[],
	friendIds: readonly string[]
): Promise<void> {
	const myRuns = personalRuns(mine);
	if (myRuns.size === 0) {
		return;
	}
	const first = Math.min(
		...[...myRuns.values()].flat().map((run) => run.startedAt)
	);
	const theirs = await db
		.collection<SessionRow>(RUN_SESSIONS)
		.find(
			{
				runId: PERSONAL_RUN_ID,
				steamId: { $in: [...friendIds] },
				syncedAt: { $gte: new Date(first) },
			},
			{ projection: { runId: 1, serverId: 1, steamId: 1, syncedAt: 1 } }
		)
		.sort({ syncedAt: -1 })
		.limit(TOGETHER_RUNS * 16)
		.toArray();
	const counted = new Map<PersonalRun, Set<string>>();
	for (const row of theirs) {
		const run = personalRun(row.runId, timeOf(row.syncedAt));
		const { serverId, steamId } = row;
		if (!run || typeof serverId !== "string" || typeof steamId !== "string") {
			continue;
		}
		for (const own of myRuns.get(serverId) ?? []) {
			const friends = counted.get(own) ?? new Set();
			if (sharedTime(own, run) > 0 && !friends.has(steamId)) {
				counted.set(own, friends.add(steamId));
				addRun(together, steamId, Math.max(own.endedAt, run.endedAt));
			}
		}
	}
}

/**
 * Per friend: how many of the player's latest runs they were in, and when
 * the latest of those was reported (ms, 0 when unknown).
 */
export async function readPlayedTogether(
	db: Db,
	steamId: string,
	friendIds: readonly string[]
): Promise<Together> {
	const together: Together = new Map();
	if (friendIds.length === 0) {
		return together;
	}
	const mine = await db
		.collection<SessionRow>(RUN_SESSIONS)
		.find({ steamId }, { projection: { runId: 1, serverId: 1, syncedAt: 1 } })
		.sort({ syncedAt: -1 })
		.limit(TOGETHER_RUNS)
		.toArray();
	await addPersonalRuns(db, together, mine, friendIds);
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
		addRun(together, row.steamId, Math.max(mineAt, timeOf(row.syncedAt)));
	}
	return together;
}

/** Each friend's career level, from all their XP (progress-reads.ts). */
export async function readCareerLevels(
	db: Db,
	ids: readonly string[]
): Promise<Map<string, number>> {
	const levels = new Map<string, number>();
	for (const [steamId, progress] of await latestProgressOf(db, ids)) {
		levels.set(
			steamId,
			getCasualProgression(nonNegativeNumber(progress.xp?.career)).level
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
