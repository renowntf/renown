import {
	CONDUCT_WINDOW_MS,
	type ConductOffence,
	type ConductRecord,
	conductCooldownUntil,
	conductRefusalLine,
	effectiveTunables,
	type QueueConduct,
	queueConduct,
	type TunableOverrides,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";
import { SEAT_FRESH_MS } from "./matchmaking-model";
import { adminSteamIds } from "./steam-account";

// Queue conduct (game-data conduct.ts): the offences of each merc and what
// they cost.
//
// `renown_leavers` keeps one record per merc, keyed by Steam ID: their
// offences of the last 24 hours, and how many runs they left and matches
// they missed in all (admin view only). The collection keeps its first name,
// from when it held only runs left mid-way, so no record is lost.
//
// Each offence has a key, so the same thing counts once however often it is
// reported: `serverId:runId` for a run left, `noshow:serverId:holdEnd` for a
// missed match, `declined:serverId:holdEnd` for a found match left.
//
// Admins never get an offence or a cooldown: what they do on the servers is
// testing and running them. With Admin's queue penalties off (the default
// for now, #84), nobody does.
//
// A crash costs nothing, and a merc who comes back to the run they left gets
// that leave taken back (short-handed-store.ts).

export const LEAVERS = "renown_leavers";

/** Offences kept per merc: more than the window ever needs. */
const KEPT = 20;

export interface StoredLeave {
	at: Date;
	key: string;
	reason: ConductOffence;
}

export interface StoredLeaver {
	/** The Steam ID. */
	_id: string;
	/** Until when the queue is closed to the merc, as of the last offence. */
	cooldownUntil: Date | null;
	/** Offences of the last 24 hours, oldest first. */
	leaves: StoredLeave[];
	/** Matches missed or left once found, in all. Admin view only. */
	matchesMissed?: number;
	/** Runs left mid-way in all. Admin view only. */
	runsLeft: number;
	updatedAt: Date;
}

/**
 * Whether the queue counts offences and closes itself to mercs in a
 * cooldown: Admin's tunable `party.queuePenalties`, off by default while
 * matchmaking is mended (#84). Off, nothing is counted and nobody waits.
 */
export async function queuePenaltiesOn(db: Db): Promise<boolean> {
	const stored = await db
		.collection<{ _id: string; tunables?: TunableOverrides }>(
			"renown_game_config"
		)
		.findOne({ _id: "current" }, { projection: { tunables: 1 } });
	return effectiveTunables(stored).party.queuePenalties;
}

/** One offence to count. */
export interface OffenceReport {
	key: string;
	reason: ConductOffence;
	steamId: string;
}

function records(leaves: readonly StoredLeave[]): ConductRecord[] {
	return leaves.map((leave) => ({
		at: leave.at.getTime(),
		kind: leave.reason,
	}));
}

/** A clean record, for a merc with no offences. */
export function emptyLeaver(steamId: string, now: number): StoredLeaver {
	return {
		_id: steamId,
		cooldownUntil: null,
		leaves: [],
		matchesMissed: 0,
		runsLeft: 0,
		updatedAt: new Date(now),
	};
}

/**
 * Mercs on a server's teams as its latest report says, or null when it never
 * reported or went quiet. A merc in spectator is not on a team.
 */
export function mercsOnServer(
	heartbeat:
		| Pick<StoredServerHeartbeat, "players" | "syncedAt">
		| null
		| undefined,
	now: number
): number | null {
	if (!heartbeat || now - heartbeat.syncedAt.getTime() > SEAT_FRESH_MS) {
		return null;
	}
	return Math.max(0, Math.trunc(heartbeat.players));
}

/**
 * Counts an offence. Answers whether it counted (false for one already
 * counted, or for an admin) and the merc's record after it.
 */
export async function recordOffence(
	db: Db,
	report: OffenceReport,
	now: number
): Promise<{ counted: boolean; leaver: StoredLeaver }> {
	const collection = db.collection<StoredLeaver>(LEAVERS);
	const before = await collection.findOne({ _id: report.steamId });
	if (
		!(await queuePenaltiesOn(db)) ||
		(await adminSteamIds(db, [report.steamId])).has(report.steamId)
	) {
		return {
			counted: false,
			leaver: before ?? emptyLeaver(report.steamId, now),
		};
	}
	const kept = (before?.leaves ?? []).filter(
		(leave) => now - leave.at.getTime() < CONDUCT_WINDOW_MS
	);
	if (kept.some((leave) => leave.key === report.key)) {
		return {
			counted: false,
			leaver: before ?? emptyLeaver(report.steamId, now),
		};
	}
	const leaves = [
		...kept,
		{ at: new Date(now), key: report.key, reason: report.reason },
	].slice(-KEPT);
	const until = conductCooldownUntil(records(leaves), now);
	const inRun = report.reason === "left" || report.reason === "afk";
	const leaver: StoredLeaver = {
		_id: report.steamId,
		cooldownUntil: until === null ? null : new Date(until),
		leaves,
		matchesMissed: (before?.matchesMissed ?? 0) + (inRun ? 0 : 1),
		runsLeft: (before?.runsLeft ?? 0) + (inRun ? 1 : 0),
		updatedAt: new Date(now),
	};
	await collection.updateOne(
		{ _id: report.steamId },
		{
			$set: {
				cooldownUntil: leaver.cooldownUntil,
				leaves: leaver.leaves,
				matchesMissed: leaver.matchesMissed ?? 0,
				runsLeft: leaver.runsLeft,
				updatedAt: leaver.updatedAt,
			},
		},
		{ upsert: true }
	);
	return { counted: true, leaver };
}

/**
 * Takes back the offence with this key: a merc who left a run and came back
 * to it before it ended let nobody down for good. The cooldown is worked out
 * again from the offences left. Answers whether there was one to take back.
 */
export async function forgiveOffence(
	db: Db,
	steamId: string,
	key: string,
	now: number
): Promise<{ forgiven: boolean; leaver: StoredLeaver }> {
	const collection = db.collection<StoredLeaver>(LEAVERS);
	const before = await collection.findOne({ _id: steamId });
	const taken = before?.leaves.find((leave) => leave.key === key);
	if (!(before && taken)) {
		return { forgiven: false, leaver: before ?? emptyLeaver(steamId, now) };
	}
	const leaves = before.leaves.filter((leave) => leave.key !== key);
	const until = conductCooldownUntil(records(leaves), now);
	const inRun = taken.reason === "left" || taken.reason === "afk";
	const leaver: StoredLeaver = {
		...before,
		cooldownUntil: until === null ? null : new Date(until),
		leaves,
		runsLeft: Math.max(0, before.runsLeft - (inRun ? 1 : 0)),
		updatedAt: new Date(now),
	};
	await collection.updateOne(
		{ _id: steamId },
		{
			$set: {
				cooldownUntil: leaver.cooldownUntil,
				leaves: leaver.leaves,
				runsLeft: leaver.runsLeft,
				updatedAt: leaver.updatedAt,
			},
		}
	);
	return { forgiven: true, leaver };
}

/** A merc's standing with the queue, as the portal shows it. Clean for admins. */
export async function readConduct(
	db: Db,
	steamId: string,
	now: number
): Promise<QueueConduct> {
	if (
		!(await queuePenaltiesOn(db)) ||
		(await adminSteamIds(db, [steamId])).has(steamId)
	) {
		return queueConduct([], now);
	}
	const leaver = await db
		.collection<StoredLeaver>(LEAVERS)
		.findOne({ _id: steamId });
	return { ...queueConduct(records(leaver?.leaves ?? []), now), counts: true };
}

/**
 * Why these mercs cannot queue now, or null when they can. A party waits for
 * its member with the longest cooldown; `names` gives that member's name.
 */
export async function conductQueueRefusal(
	db: Db,
	steamIds: readonly string[],
	now: number,
	names: ReadonlyMap<string, string> = new Map()
): Promise<string | null> {
	if (steamIds.length === 0 || !(await queuePenaltiesOn(db))) {
		return null;
	}
	const admins = await adminSteamIds(db, steamIds);
	const judged = steamIds.filter((steamId) => !admins.has(steamId));
	if (judged.length === 0) {
		return null;
	}
	const leavers = await db
		.collection<StoredLeaver>(LEAVERS)
		.find({ _id: { $in: judged } })
		.limit(judged.length)
		.toArray();
	let worst: { steamId: string; until: number } | null = null;
	for (const leaver of leavers) {
		const until = conductCooldownUntil(records(leaver.leaves), now) ?? 0;
		if (until > now && (!worst || until > worst.until)) {
			worst = { steamId: leaver._id, until };
		}
	}
	if (!worst) {
		return null;
	}
	const solo = steamIds.length === 1;
	return conductRefusalLine(
		worst.until,
		now,
		solo ? null : (names.get(worst.steamId) ?? "A party member")
	);
}

/** The admin view: mercs with offences, most recent first. */
export async function readLeavers(
	db: Db,
	now: number,
	limit = 100
): Promise<
	{
		cooldownUntil: string | null;
		lastLeftAt: string | null;
		leavesToday: number;
		matchesMissed: number;
		offencesToday: Partial<Record<ConductOffence, number>>;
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
			(leave) => now - leave.at.getTime() < CONDUCT_WINDOW_MS
		);
		const offencesToday: Partial<Record<ConductOffence, number>> = {};
		for (const leave of today) {
			offencesToday[leave.reason] = (offencesToday[leave.reason] ?? 0) + 1;
		}
		const until = conductCooldownUntil(records(leaver.leaves), now);
		return {
			cooldownUntil: until === null ? null : new Date(until).toISOString(),
			lastLeftAt: leaver.leaves.at(-1)?.at.toISOString() ?? null,
			leavesToday: today.length,
			matchesMissed: leaver.matchesMissed ?? 0,
			offencesToday,
			runsLeft: leaver.runsLeft,
			steamId: leaver._id,
		};
	});
}
