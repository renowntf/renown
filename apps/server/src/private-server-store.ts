import {
	PRIVATE_SERVER_ALLOW_MAX,
	PRIVATE_SERVER_IDLE_MINUTES,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";
import { claimOnce } from "./lib/mongo-once";
import { heldCrew } from "./matchmaking";
import {
	SEAT_FRESH_MS,
	type StoredQueueTicket,
	type StoredServerOrder,
} from "./matchmaking-model";
import { PASSES, passUntil } from "./pass-store";
import {
	PUBLIC_SERVER_ACCESS,
	readOwnedAccess,
	readServerAccess,
	releaseServerAccess,
	type ServerAccess,
	writeServerAccess,
} from "./server-access-store";
import { SERVER_ORDERS } from "./server-orders";
import { isFree, serverTypeOf } from "./server-pool";
import { isAsleep } from "./server-sleep";
import { Database } from "./services/database";
import { ONLINE_WINDOW_MS } from "./store";

// Private servers of the Renown Pass. A Pass holder claims one empty public
// server and picks who may join it. The claim is the source of truth; the
// server's access record (server-access-store.ts) follows it, and the game
// server hears that record in the answer to its next heartbeat.
//
// A claim goes through these steps:
//   1. Open. Only an idle, empty, public server is taken, and never one that
//      would leave fewer public servers than the tunable `keepPublic`.
//   2. Told. The first heartbeat after it still says nobody is on: the
//      answer shuts the server, and only now do the host and the list see
//      its address. A merc who walked in first keeps the server public.
//   3. Closing. The host closed it, or the Pass ended. The run in progress
//      is played out with the same list.
//   4. Released. The claim is gone and the server is public again.
// See docs/internal/private-servers.md.

export const PRIVATE_SERVERS = "renown_private_servers";
/** An open private server nobody is on goes back after this long. */
export const PRIVATE_IDLE_MS = PRIVATE_SERVER_IDLE_MINUTES * 60_000;
/** A server whose last report had mercs on is kept this long without a new
 * one: the API may have been away, not the server. */
const PRIVATE_SILENT_MS = 10 * 60_000;
/** A closing server goes back after this long, whatever it reports. */
export const PRIVATE_CLOSE_MAX_MS = 3 * 3_600_000;
/** `lastUsedAt` is written again only once it is this old. */
const USED_EVERY_MS = 60_000;
/** Tries at a list change that another change got in front of. */
const LIST_TRIES = 3;
const HEARTBEATS = "renown_server_heartbeats";
const TICKETS = "renown_queue_tickets";

export type PrivateServerClaim = {
	/** The host's SteamID64: one private server each. */
	_id: string;
	/** Who may join, the host first. */
	allow: string[];
	/** When the host closed it or the Pass ended. Null while it is open. */
	closedAt: Date | null;
	/** The map and mission it ran when it was first seen closing. */
	closingRun: string | null;
	label: string;
	lastUsedAt: Date;
	openedAt: Date;
	/** Counts the changes to the list, so two at once never lose one. */
	rev: number;
	serverId: string;
	/** When the game server was first answered that it is private. */
	toldAt: Date | null;
};

/** What the rules read of a server. */
export type ServerReport = Pick<
	StoredServerHeartbeat,
	| "crewHeld"
	| "crewHeldUntil"
	| "map"
	| "missionId"
	| "players"
	| "runInProgress"
>;

/** A server's heartbeat row, with its private flag. */
export type StoredRow = StoredServerHeartbeat & {
	private?: boolean;
	status?: string;
};

const claims = (db: Db) => db.collection<PrivateServerClaim>(PRIVATE_SERVERS);

export const ensurePrivateServerIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(async (db) => {
		await claims(db).createIndex({ serverId: 1 }, { unique: true });
		await claims(db).createIndex({ allow: 1 });
		await db.collection(PASSES).createIndex({ updatedAt: -1 });
	});
}).pipe(Effect.ignore);

/** Whether the queue promised the server to somebody. */
async function isPromised(
	db: Db,
	serverId: string,
	now: Date
): Promise<boolean> {
	const [order, ticket] = await Promise.all([
		db.collection<StoredServerOrder>(SERVER_ORDERS).findOne({ _id: serverId }),
		db.collection<StoredQueueTicket>(TICKETS).findOne({
			"match.expiresAt": { $gt: now },
			"match.serverId": serverId,
		}),
	]);
	return Boolean(
		(order && order.expiresAt.getTime() > now.getTime()) || ticket
	);
}

/** Someone is on the server, or it holds a slot for one who dropped out. */
const inUse = (report: ServerReport, now: Date): boolean =>
	Math.trunc(report.players) > 0 || heldCrew(report, now.getTime()).length > 0;

const runOf = (report: ServerReport): string =>
	`${report.map}|${report.missionId}`;

/** Whether a closing server is done with the run it closed in. */
function runIsOver(
	claim: PrivateServerClaim,
	report: ServerReport,
	now: Date
): boolean {
	return (
		!inUse(report, now) ||
		report.runInProgress !== true ||
		(claim.closingRun !== null && claim.closingRun !== runOf(report)) ||
		now.getTime() - (claim.closedAt?.getTime() ?? 0) > PRIVATE_CLOSE_MAX_MS
	);
}

/** Gives the server back to the public pool. */
async function release(
	db: Db,
	claim: PrivateServerClaim,
	now: Date
): Promise<null> {
	const gone = await claims(db).deleteOne({
		_id: claim._id,
		serverId: claim.serverId,
	});
	// Whoever deleted the claim also opens the server. When that write is
	// lost, the next heartbeat finds an owner with no claim and opens it.
	if (gone.deletedCount > 0) {
		await releaseServerAccess(db, claim.serverId, claim._id, now);
	}
	return null;
}

/** Changes fields of the claim, and answers the claim with them. */
async function change(
	db: Db,
	claim: PrivateServerClaim,
	fields: Partial<Omit<PrivateServerClaim, "_id">>
): Promise<PrivateServerClaim> {
	await claims(db).updateOne(
		{ _id: claim._id, serverId: claim.serverId },
		{ $set: fields }
	);
	return { ...claim, ...fields };
}

/**
 * Applies the rules to a claim. Null when the server went back to the pool.
 * `heard` is true in the heartbeat itself, whose answer tells the game server
 * it is private.
 */
async function settleClaim(
	db: Db,
	claim: PrivateServerClaim,
	report: ServerReport,
	now: Date,
	heard = false
): Promise<PrivateServerClaim | null> {
	let current = claim;
	if (!current.closedAt && !(await passUntil(db, current._id, now))) {
		current = await change(db, current, { closedAt: now });
	}
	if (current.closedAt) {
		if (runIsOver(current, report, now)) {
			return release(db, current, now);
		}
		return current.closingRun === null
			? change(db, current, { closingRun: runOf(report) })
			: current;
	}
	const used = inUse(report, now);
	if (!current.toldAt) {
		if (!heard) {
			return current;
		}
		// Someone walked in, or the queue seated a party, before the game
		// server heard of the claim: they were first.
		return used || (await isPromised(db, current.serverId, now))
			? release(db, current, now)
			: change(db, current, { lastUsedAt: now, toldAt: now });
	}
	const quietMs = now.getTime() - current.lastUsedAt.getTime();
	if (used) {
		return quietMs > USED_EVERY_MS
			? change(db, current, { lastUsedAt: now })
			: current;
	}
	return quietMs > PRIVATE_IDLE_MS ? release(db, current, now) : current;
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
	a.length === b.length && a.every((entry, index) => entry === b[index]);

/**
 * The access a heartbeat is answered with, after the rules ran on the claim
 * of that server. `claimed` keeps the fleet from putting it to sleep.
 */
export async function settleHeartbeat(
	db: Db,
	serverId: string,
	report: ServerReport,
	now: Date
): Promise<{ access: ServerAccess; claimed: boolean }> {
	// The access first: an owner read before a missing claim is a claim that
	// is really gone, not one that is being opened.
	const { access, owner } = await readOwnedAccess(db, serverId);
	const found = await claims(db).findOne({ serverId });
	if (!found) {
		if (owner === null) {
			return { access, claimed: false };
		}
		await releaseServerAccess(db, serverId, owner, now);
		return { access: PUBLIC_SERVER_ACCESS, claimed: false };
	}
	const claim = await settleClaim(db, found, report, now, true);
	if (!claim) {
		return { access: await readServerAccess(db, serverId), claimed: false };
	}
	const wanted: ServerAccess = { allow: claim.allow, private: true };
	if (owner !== claim._id || !sameList(access.allow, claim.allow)) {
		await writeServerAccess(db, serverId, wanted, now, claim._id);
	}
	return { access: wanted, claimed: true };
}

/** The server's last report, however old it is. */
export const lastRow = (db: Db, serverId: string) =>
	db.collection<StoredServerHeartbeat>(HEARTBEATS).findOne({ serverId });

const silentMs = (row: StoredServerHeartbeat, now: Date): number =>
	now.getTime() - row.syncedAt.getTime();

/** Whether the server still reports. */
export const isReporting = (row: StoredServerHeartbeat, now: Date): boolean =>
	silentMs(row, now) <= ONLINE_WINDOW_MS;

/** Silent for a short while only, with mercs on in its last report. */
export const silentInUse = (row: StoredServerHeartbeat, now: Date): boolean =>
	silentMs(row, now) <= PRIVATE_SILENT_MS && inUse(row, row.syncedAt);

/** The server's row, or undefined once it stopped reporting. */
export async function reportingRow(
	db: Db,
	serverId: string,
	now: Date
): Promise<StoredServerHeartbeat | undefined> {
	const row = await lastRow(db, serverId);
	return row && isReporting(row, now) ? row : undefined;
}

/** The host's private server after the rules ran on it, or null. */
export async function hostClaim(
	db: Db,
	host: string,
	now: Date
): Promise<PrivateServerClaim | null> {
	const claim = await claims(db).findOne({ _id: host });
	if (!claim) {
		return null;
	}
	const row = await lastRow(db, claim.serverId);
	if (row && isReporting(row, now)) {
		return settleClaim(db, claim, row, now);
	}
	return row && silentInUse(row, now) ? claim : release(db, claim, now);
}

/**
 * The servers a holder could take, the best first, and how many are in the
 * public pool now. One of the type with the most servers goes first, then
 * the lowest id, as in the pool's own moves (server-pool.ts).
 */
async function publicPool(
	db: Db,
	now: Date
): Promise<{ free: StoredRow[]; open: number }> {
	const [rows, taken, orders, held] = await Promise.all([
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
		claims(db).find({}).limit(100).toArray(),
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
	const claimed = new Set(taken.map((claim) => claim.serverId));
	const promised = new Set([
		...orders.map((order) => order._id),
		...held.flatMap((ticket) => ticket.match?.serverId ?? []),
	]);
	const pool = rows.filter(
		(row) =>
			Boolean(row.connectAddress) &&
			serverTypeOf(row) !== null &&
			!isAsleep(row) &&
			!claimed.has(row.serverId)
	);
	const ofType = (row: StoredRow) =>
		pool.filter((other) => serverTypeOf(other) === serverTypeOf(row)).length;
	const free = pool
		.filter((row) =>
			isFree(
				row,
				row.adminHeld === true || promised.has(row.serverId),
				now.getTime()
			)
		)
		.sort(
			(a, b) => ofType(b) - ofType(a) || a.serverId.localeCompare(b.serverId)
		);
	return { free, open: pool.length };
}

export type OpenResult =
	| { ok: true }
	/** "closing": the last one is still finishing its run. "none": no server
	 * is free to take. */
	| { ok: false; reason: "closing" | "none" };

/**
 * Takes a server for a Pass holder. A holder who has one keeps it, so asking
 * twice is harmless. The caller checked the Pass, and runs this in the
 * queue's turn (Queue.alone) so no party is seated on it meanwhile.
 */
export async function openPrivateServer(
	db: Db,
	host: string,
	keepPublic: number,
	now: Date
): Promise<OpenResult> {
	const existing = await hostClaim(db, host, now);
	if (existing) {
		return existing.closedAt ? { ok: false, reason: "closing" } : { ok: true };
	}
	const { free, open } = await publicPool(db, now);
	const [chosen] = free;
	if (!chosen || open - 1 < keepPublic) {
		return { ok: false, reason: "none" };
	}
	// The unique ids of holder and server settle two requests at once.
	const claimed = await claimOnce(claims(db), {
		_id: host,
		allow: [host],
		closedAt: null,
		closingRun: null,
		label: chosen.label,
		lastUsedAt: now,
		openedAt: now,
		rev: 0,
		serverId: chosen.serverId,
		toldAt: null,
	});
	if (!claimed) {
		return { ok: false, reason: "none" };
	}
	await writeServerAccess(
		db,
		chosen.serverId,
		{ allow: [host], private: true },
		now,
		host
	);
	return { ok: true };
}

export type ListResult =
	| { ok: true }
	| { ok: false; reason: "busy" | "closing" | "full" | "none" };

/**
 * Lets mercs on the host's server and takes others off the list. Naming one
 * who is on it already, or not on it, changes nothing. The host stays.
 */
export async function changePrivateList(
	db: Db,
	host: string,
	{ add, remove }: { add: readonly string[]; remove: readonly string[] },
	now: Date
): Promise<ListResult> {
	let claim = await hostClaim(db, host, now);
	for (let tries = 0; tries < LIST_TRIES; tries++) {
		if (!claim) {
			return { ok: false, reason: "none" };
		}
		if (claim.closedAt) {
			return { ok: false, reason: "closing" };
		}
		const gone = new Set(remove);
		const allow = [
			...new Set([
				host,
				...claim.allow.filter((steamId) => !gone.has(steamId)),
				...add,
			]),
		];
		if (sameList(allow, claim.allow)) {
			return { ok: true };
		}
		if (allow.length > PRIVATE_SERVER_ALLOW_MAX) {
			return { ok: false, reason: "full" };
		}
		const saved = await claims(db).updateOne(
			{ _id: host, rev: claim.rev, serverId: claim.serverId },
			{ $set: { allow, lastUsedAt: now, rev: claim.rev + 1 } }
		);
		if (saved.matchedCount > 0) {
			await writeServerAccess(
				db,
				claim.serverId,
				{ allow, private: true },
				now,
				host
			);
			return { ok: true };
		}
		claim = (await claims(db).findOne({ _id: host })) ?? null;
	}
	return { ok: false, reason: "busy" };
}

/** Closes the server: at once when idle or silent, else after the run. */
export async function closePrivateServer(
	db: Db,
	host: string,
	now: Date
): Promise<void> {
	await claims(db).updateOne(
		{ _id: host, closedAt: null },
		{ $set: { closedAt: now } }
	);
	const claim = await hostClaim(db, host, now);
	if (claim && !(await reportingRow(db, claim.serverId, now))) {
		await release(db, claim, now);
	}
}

/** An admin sets the server's access by hand: that wins over a claim. */
export async function dropClaimOn(db: Db, serverId: string): Promise<void> {
	await claims(db).deleteOne({ serverId });
}

/** The private servers of others that let this merc in. */
export async function claimsLetting(
	db: Db,
	steamId: string,
	limit: number
): Promise<PrivateServerClaim[]> {
	return claims(db)
		.find({ _id: { $ne: steamId }, allow: steamId })
		.limit(limit)
		.toArray();
}
