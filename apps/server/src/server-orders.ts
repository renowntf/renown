import type { PlaylistEntry, ServerTypeId } from "@renown/game-data";
import { Clock, Effect } from "effect";

import type { StoredServerHeartbeat } from "./domain";
import {
	PREPARE_MS,
	type StoredQueueTicket,
	type StoredServerOrder,
} from "./matchmaking-model";
import { isFree, walkInMoves } from "./server-pool";
import { Database } from "./services/database";
import { ORDER_IDLE_MS } from "./services/queue-model";
import { ONLINE_WINDOW_MS } from "./store";

// Orders: what the queue told a game server to run. The queue writes one
// when it seats a party on an empty server that runs another mission, or on
// an empty server of another playlist (the servers form one pool). The game
// server reads it through the playlist route every few seconds while it is
// empty, switches playlist when told to, loads the mission, and says so on
// its next map start. With no order, an empty server can be moved to a
// walk-in type that has no server (server-pool.ts).

export const SERVER_ORDERS = "renown_server_orders";

/** An order lives this long at most. A party seldom plays longer. */
export const ORDER_TTL_MS = 6 * 3_600_000;

/** What the playlist route answers differently for a server under an order. */
export type OrderedPlaylist = {
	/** False while the server still has to load the ordered mission. */
	loaded: boolean;
	/** The mission to load next, or undefined to keep the usual rotation. */
	next: PlaylistEntry | undefined;
	/**
	 * Set when the order is for another playlist: the server switches to it
	 * first, then asks again there.
	 */
	switchTo?: ServerTypeId;
};

/**
 * Whether the queue holds a slot on the server: its mission is up, or the
 * server still loads it.
 */
export const holdsSlot = Effect.fn("holdsSlot")(function* (
	serverId: string,
	now: number
) {
	const database = yield* Database;
	const ticket = yield* database.run((db) =>
		db.collection<StoredQueueTicket>("renown_queue_tickets").findOne({
			"match.expiresAt": { $gt: new Date(now) },
			"match.serverId": serverId,
		})
	);
	return Boolean(ticket);
});

/**
 * Drops the order of an empty server whose party is gone, and says so. The
 * queue does this too (services/queue-seats.ts), but only while somebody is
 * in it. Until then the server stayed on that party's playlist, and nobody
 * could walk in on another type or have the server for themselves (#401).
 */
const dropSpentOrder = Effect.fn("dropSpentOrder")(function* (
	order: StoredServerOrder,
	now: number
) {
	const spent = order.fulfilledAt
		? now - order.fulfilledAt.getTime() > ORDER_IDLE_MS
		: now - order.createdAt.getTime() > PREPARE_MS;
	if (!spent) {
		return false;
	}
	const database = yield* Database;
	const heartbeat = yield* database.run((db) =>
		db
			.collection<StoredServerHeartbeat>("renown_server_heartbeats")
			.findOne({ serverId: order._id })
	);
	if (!(heartbeat && isFree(heartbeat, false, now))) {
		return false;
	}
	if (yield* holdsSlot(order._id, now)) {
		return false;
	}
	// Only the order that was read: the queue may have written a new one.
	yield* database.run((db) =>
		db.collection<StoredServerOrder>(SERVER_ORDERS).deleteOne({
			_id: order._id,
			createdAt: order.createdAt,
			fulfilledAt: order.fulfilledAt ?? null,
		})
	);
	return true;
});

/**
 * Applies the order of a game server to what the playlist route tells it.
 * `current` is the entry the server says it runs, when it is one of the
 * window. A server that reports the ordered mission has its order marked as
 * done, which lets the waiting party in.
 */
export const applyServerOrder = Effect.fn("applyServerOrder")(function* (
	serverId: string,
	playlistId: ServerTypeId,
	entries: readonly PlaylistEntry[],
	current: PlaylistEntry | undefined
) {
	const database = yield* Database;
	const now = yield* Clock.currentTimeMillis;
	const order = yield* database.run((db) =>
		db.collection<StoredServerOrder>(SERVER_ORDERS).findOne({ _id: serverId })
	);
	if (!order || order.expiresAt.getTime() <= now) {
		return;
	}
	if (yield* dropSpentOrder(order, now)) {
		return;
	}
	if (order.playlistId !== playlistId) {
		// Taken over by another playlist: switch to it while the order waits.
		return order.fulfilledAt
			? undefined
			: ({
					loaded: false,
					next: undefined,
					switchTo: order.playlistId,
				} satisfies OrderedPlaylist);
	}
	const target = entries.find((entry) => entry.id === order.entryId);
	if (!order.fulfilledAt) {
		// The mission left the window since the order: nothing to load.
		if (!target) {
			return;
		}
		if (current?.id !== target.id) {
			return { loaded: false, next: target } satisfies OrderedPlaylist;
		}
		yield* database.run((db) =>
			db
				.collection<StoredServerOrder>(SERVER_ORDERS)
				.updateOne({ _id: serverId }, { $set: { fulfilledAt: new Date(now) } })
		);
	}
	// After the ordered mission the server plays the party's other missions
	// in their order, and goes back to the usual rotation when there is only
	// the one.
	const wanted = order.wanted.flatMap((id) => {
		const entry = entries.find((candidate) => candidate.id === id);
		return entry ? [entry] : [];
	});
	if (wanted.length < 2) {
		return { loaded: true, next: undefined } satisfies OrderedPlaylist;
	}
	const index = wanted.findIndex((entry) => entry.id === current?.id);
	return {
		loaded: true,
		next: wanted[(index + 1) % wanted.length],
	} satisfies OrderedPlaylist;
});

/**
 * The walk-in type an empty server with no order moves to, if any
 * (server-pool.ts). `current` is what the server runs now, by its own word.
 * Every server works out the same moves from the same reports, so only the
 * chosen one moves.
 */
export const walkInSwitch = Effect.fn("walkInSwitch")(function* (
	serverId: string,
	current: ServerTypeId,
	adminHeld = false
) {
	const database = yield* Database;
	const now = yield* Clock.currentTimeMillis;
	const [heartbeats, orders, held] = yield* Effect.all(
		[
			database.run((db) =>
				db
					.collection<StoredServerHeartbeat>("renown_server_heartbeats")
					// A private server is never moved.
					.find({
						private: { $ne: true },
						syncedAt: { $gte: new Date(now - ONLINE_WINDOW_MS) },
					})
					.limit(100)
					.toArray()
			),
			database.run((db) =>
				db
					.collection<StoredServerOrder>(SERVER_ORDERS)
					.find({})
					.limit(200)
					.toArray()
			),
			database.run((db) =>
				db
					.collection<StoredQueueTicket>("renown_queue_tickets")
					.find(
						{ "match.expiresAt": { $gt: new Date(now) } },
						{ projection: { "match.serverId": 1 } }
					)
					.limit(500)
					.toArray()
			),
		],
		{ concurrency: "unbounded" }
	);
	const heldServers = new Set(
		held.flatMap((ticket) => (ticket.match ? [ticket.match.serverId] : []))
	);
	return walkInMoves({ heartbeats, heldServers, orders }, now, {
		held: adminHeld,
		serverId,
		type: current,
	}).get(serverId);
});
