import type { PlaylistEntry, PlaylistId } from "@renown/game-data";
import { Clock, Effect } from "effect";

import type { StoredServerOrder } from "./matchmaking";
import { Database } from "./services/database";

// Orders: what the queue told a game server to run. The queue writes one
// when it seats a party on an empty server that runs another mission, or on
// an empty server of another playlist (the servers form one pool). The game
// server reads it through the playlist route every few seconds while it is
// empty, switches playlist when told to, loads the mission, and says so on
// its next map start.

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
	switchTo?: PlaylistId;
};

/**
 * Applies the order of a game server to what the playlist route tells it.
 * `current` is the entry the server says it runs, when it is one of the
 * window. A server that reports the ordered mission has its order marked as
 * done, which lets the waiting party in.
 */
export const applyServerOrder = Effect.fn("applyServerOrder")(function* (
	serverId: string,
	playlistId: PlaylistId,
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
				.updateOne(
					{ _id: serverId },
					{ $set: { fulfilledAt: new Date(now) } }
				)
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
