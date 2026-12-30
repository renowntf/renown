import type { Db } from "mongodb";

import { claimOnce, isDuplicateKey } from "./lib/mongo-once";
import {
	SEAT_FRESH_MS,
	type StoredQueueTicket,
	type StoredServerOrder,
} from "./matchmaking-model";
import { PARTIES, pruneParty, type StoredParty } from "./party-rules";
import {
	isReporting,
	lastRow,
	PRIVATE_SERVERS,
	type PrivateServerClaim,
	type StoredRow,
	silentInUse,
} from "./private-server-store";
import { writeServerAccess } from "./server-access-store";
import { SERVER_ORDERS } from "./server-orders";
import { isFree, serverTypeOf } from "./server-pool";
import { isAsleep } from "./server-sleep";
import {
	endWorkshopRun,
	HEARTBEATS,
	newWorkshopOrder,
	TICKETS,
	type WorkshopRun,
	workshopAccess,
	workshopOwner,
	workshopRuns,
} from "./workshop-run-store";

// Taking a server for a party's workshop mission (#360). The order of it:
//   1. The server the party is on already, when nobody else is on it and its
//      first wave has not started.
//   2. An empty public server whose plugin plays workshop missions, as a Pass
//      holder's private server is chosen (private-server-store.ts).
// A server with a run, a stranger, a held slot, an order or a seat promised by
// the queue is never taken. The caller runs the start in the queue's turn.

/** RED seats of a Mann vs. Machine mission. */
export const WORKSHOP_PARTY_MAX = 6;
/** The live report a server sends every few seconds counts this long. */
const LIVE_FRESH_MS = 30_000;
const LIVE_MATCHES = "renown_live_matches";

/** What the start reads of a server's live report (routes/live.ts). */
interface LiveSeats {
	_id: string;
	phase: string;
	steamIds: string[];
	syncedAt: Date;
	wave: number;
}

/** The merc's party, its leader first. A merc without one is on their own. */
export interface WorkshopParty {
	leads: boolean;
	mercs: string[];
}

export async function workshopParty(
	db: Db,
	steamId: string,
	now: Date
): Promise<WorkshopParty> {
	const stored = await db
		.collection<StoredParty>(PARTIES)
		.findOne({ memberIds: steamId });
	const party = stored && pruneParty(stored, now.getTime(), steamId);
	if (!party) {
		return { leads: true, mercs: [steamId] };
	}
	const { leaderId } = party;
	return {
		leads: leaderId === steamId,
		mercs: [leaderId, ...party.memberIds.filter((id) => id !== leaderId)],
	};
}

/**
 * The open run one of these mercs is in, or null. One whose server stopped
 * reporting is closed first, as no heartbeat does it any more. While mercs may
 * still play there (the API may have been away) it stays open, unless its
 * leader stopped it.
 */
export async function openRunOf(
	db: Db,
	mercs: readonly string[],
	now: Date
): Promise<WorkshopRun | null> {
	const run = await workshopRuns(db).findOne({
		mercs: { $in: [...mercs] },
		open: true,
	});
	if (!run) {
		return null;
	}
	const row = await lastRow(db, run._id);
	if (
		row &&
		(isReporting(row, now) || (run.ended === null && silentInUse(row, now)))
	) {
		return run;
	}
	await endWorkshopRun(db, run, "The server went away.", now);
	return null;
}

/** Whether nobody but the party is on the server, and no wave was played. */
function isPartysOwn(
	row: StoredRow,
	live: LiveSeats | undefined,
	mercs: ReadonlySet<string>,
	now: Date
): boolean {
	const crewUntil = row.crewHeldUntil?.getTime() ?? 0;
	return (
		live !== undefined &&
		now.getTime() - live.syncedAt.getTime() <= LIVE_FRESH_MS &&
		live.phase === "setup" &&
		live.wave <= 1 &&
		live.steamIds.length > 0 &&
		live.steamIds.length === Math.trunc(row.players) &&
		live.steamIds.every((steamId) => mercs.has(steamId)) &&
		((row.crewHeld?.length ?? 0) === 0 || crewUntil <= now.getTime())
	);
}

/** The server a party would get now, or null. */
export async function serverForParty(
	db: Db,
	mercs: readonly string[],
	keepPublic: number,
	now: Date
): Promise<StoredRow | null> {
	const [rows, claims, orders, held] = await Promise.all([
		db
			.collection<StoredRow>(HEARTBEATS)
			.find({
				private: { $ne: true },
				// "quiet" is a server that is up with nobody on.
				status: { $in: ["live", "quiet"] },
				syncedAt: { $gte: new Date(now.getTime() - SEAT_FRESH_MS) },
			})
			.limit(100)
			.toArray(),
		db
			.collection<PrivateServerClaim>(PRIVATE_SERVERS)
			.find({})
			.limit(100)
			.toArray(),
		db
			.collection<StoredServerOrder>(SERVER_ORDERS)
			.find({ expiresAt: { $gt: now } })
			.limit(200)
			.toArray(),
		db
			.collection<StoredQueueTicket>(TICKETS)
			.find({ "match.expiresAt": { $gt: now } })
			.limit(500)
			.toArray(),
	]);
	const claimed = new Set(claims.map((claim) => claim.serverId));
	const pool = rows.filter(
		(row) =>
			Boolean(row.connectAddress) &&
			serverTypeOf(row) !== null &&
			!isAsleep(row) &&
			!claimed.has(row.serverId)
	);
	const promised = new Set([
		...orders.map((order) => order._id),
		...held.flatMap((ticket) => ticket.match?.serverId ?? []),
	]);
	const able = pool.filter(
		(row) =>
			row.playsWorkshop === true &&
			row.adminHeld !== true &&
			serverTypeOf(row) !== "aot" &&
			row.maxPlayers >= mercs.length &&
			!promised.has(row.serverId)
	);
	const party = new Set(mercs);
	const taken = able.filter((row) => Math.trunc(row.players) > 0);
	if (taken.length > 0) {
		const live = await db
			.collection<LiveSeats>(LIVE_MATCHES)
			.find({ _id: { $in: taken.map((row) => row.serverId) } })
			.limit(100)
			.toArray();
		const own = taken.find((row) =>
			isPartysOwn(
				row,
				live.find((entry) => entry._id === row.serverId),
				party,
				now
			)
		);
		// The party has this one already, so the pool does not get smaller.
		if (own) {
			return own;
		}
	}
	if (pool.length - 1 < keepPublic) {
		return null;
	}
	const ofType = (row: StoredRow) =>
		pool.filter((other) => serverTypeOf(other) === serverTypeOf(row)).length;
	const [chosen] = able
		.filter((row) => isFree(row, false, now.getTime()))
		.sort(
			(a, b) => ofType(b) - ofType(a) || a.serverId.localeCompare(b.serverId)
		);
	return chosen ?? null;
}

/**
 * Why this merc cannot start the mission now, in words for the page, or null.
 * `run` is the open run of somebody in the party.
 */
export async function workshopBlock(
	db: Db,
	{ leads, mercs }: WorkshopParty,
	run: WorkshopRun | null,
	now: Date
): Promise<string | null> {
	if (run?.ended) {
		return "Your last server is still leaving its mission. Try again in a minute.";
	}
	if (run) {
		return run.mercs[0] === mercs[0]
			? "Your party has a mission on a server already."
			: "Somebody in your party is in another party's mission.";
	}
	if (!leads) {
		return "Only your party's leader can start it.";
	}
	if (mercs.length > WORKSHOP_PARTY_MAX) {
		return `A mission takes ${WORKSHOP_PARTY_MAX} mercs. Your party has ${mercs.length}.`;
	}
	const ticket = await db
		.collection<StoredQueueTicket>(TICKETS)
		.findOne({ _id: { $in: [...mercs] }, expiresAt: { $gt: now } });
	return ticket
		? "Your party is in the queue. Leave the queue to start a mission."
		: null;
}

/** Writes the run, in place of an ended one there. False when another run got
 * the server or one of the mercs first. */
async function claimRun(db: Db, run: WorkshopRun): Promise<boolean> {
	const { _id, ...fields } = run;
	try {
		const replaced = await workshopRuns(db).replaceOne(
			{ _id, open: false },
			fields
		);
		return (
			replaced.matchedCount > 0 || (await claimOnce(workshopRuns(db), run))
		);
	} catch (error) {
		if (isDuplicateKey(error)) {
			return false;
		}
		throw error;
	}
}

export const NO_WORKSHOP_SERVER =
	"No server is free right now. Try again in a few minutes.";

/**
 * Starts the mission for the merc's party, or answers why not. The same start
 * sent again finds its run and changes nothing.
 */
export async function startWorkshopRun(
	db: Db,
	steamId: string,
	mission: { id: string; map: string },
	keepPublic: number,
	now: Date
): Promise<{ ok: true } | { ok: false; why: string }> {
	const party = await workshopParty(db, steamId, now);
	const { mercs } = party;
	const open = await openRunOf(db, mercs, now);
	if (
		open &&
		!open.ended &&
		open.mercs[0] === steamId &&
		open.missionId === mission.id
	) {
		return { ok: true };
	}
	const why = await workshopBlock(db, party, open, now);
	if (why) {
		return { ok: false, why };
	}
	const row = await serverForParty(db, mercs, keepPublic, now);
	if (!row) {
		return { ok: false, why: NO_WORKSHOP_SERVER };
	}
	const run: WorkshopRun = {
		_id: row.serverId,
		createdAt: now,
		ended: null,
		endedAt: null,
		expiresAt: null,
		fetchedAt: null,
		here: Math.trunc(row.players),
		label: row.label,
		lastUsedAt: null,
		loadedAt: null,
		map: mission.map,
		mercs: [...mercs],
		missionId: mission.id,
		open: true,
		order: newWorkshopOrder(),
		toldAt: null,
		usedAt: null,
	};
	if (!(await claimRun(db, run))) {
		return { ok: false, why: NO_WORKSHOP_SERVER };
	}
	await writeServerAccess(
		db,
		run._id,
		workshopAccess(run),
		now,
		workshopOwner(run)
	);
	return { ok: true };
}
