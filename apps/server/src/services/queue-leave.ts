import { Clock, Effect } from "effect";
import type { Db } from "mongodb";

import { hasHeldSlot, type StoredQueueTicket } from "../matchmaking";
import { notifyQueueLeft } from "../notification-producers";
import { dropArrivals } from "../party-arrivals";
import { markReady } from "../party-ready";
import { noteDecline } from "./queue-conduct";
import { soloKey } from "./queue-model";
import type { QueueRuntime } from "./queue-runtime";
import { lookAtQueue } from "./queue-view";

// How players get out of the queue: the leader stops it for the party, a
// member leaves it alone, or a queued player joins a server on their own
// from the game.

/** More slots than one server ever holds for a mission it loads. */
const ORDER_WAITERS_MAX = 20;

/**
 * The ticket that waits longest for the mission this server still loads, of
 * the ones left in the queue.
 */
const waitsOnLoad = (runtime: QueueRuntime, serverId: string, now: number) =>
	Effect.map(
		runtime.tickets((collection) =>
			collection
				.find({
					"match.expiresAt": { $gt: new Date(now) },
					"match.serverId": serverId,
				})
				.sort({ joinedAt: 1 })
				.limit(ORDER_WAITERS_MAX)
				.toArray()
		),
		(held) =>
			held.find(
				(ticket) => hasHeldSlot(ticket, now) && ticket.match.preparingSince
			)
	);

/**
 * Calls off the missions that servers still load for these order keys. When
 * other players hold a slot for the same mission, the order goes to them
 * instead (#792): the server goes on loading it, from the same start, and
 * then takes the missions they picked. Their own Cancel calls it off.
 */
const callOffOrders = (
	runtime: QueueRuntime,
	keys: readonly string[],
	now: number
) =>
	Effect.gen(function* () {
		for (const key of keys) {
			const waiting = yield* runtime.orders((collection) =>
				collection.find({ partyId: key }).limit(10).toArray()
			);
			for (const order of waiting) {
				if (order.fulfilledAt) {
					continue;
				}
				const next = yield* waitsOnLoad(runtime, order._id, now);
				if (!next) {
					yield* runtime.orders((collection) =>
						collection.deleteOne({ _id: order._id })
					);
					continue;
				}
				const partyId = next.partyId ?? soloKey(next._id);
				const others = (next.entryIds ?? []).filter(
					(entryId) => entryId !== order.entryId
				);
				yield* runtime.orders((collection) =>
					collection.updateOne(
						{ _id: order._id },
						{ $set: { partyId, wanted: [order.entryId, ...others] } }
					)
				);
			}
		}
	});

/**
 * Cleans up after tickets that went without the rest of their party: each
 * one's own arrival and ready up go, so the party waits for them to ready up
 * before it queues again. Answers the parties nobody waits for any more.
 */
const leaveParties = (
	runtime: QueueRuntime,
	gone: readonly StoredQueueTicket[]
) =>
	Effect.gen(function* () {
		const alone = gone.filter((ticket) => !ticket.partyId);
		if (alone.length > 0) {
			yield* runtime.forgetArrivals(
				null,
				alone.map((ticket) => ticket._id)
			);
		}
		const emptied: string[] = [];
		const partyIds = new Set(gone.flatMap((ticket) => ticket.partyId || []));
		for (const partyId of partyIds) {
			const ids = gone
				.filter((ticket) => ticket.partyId === partyId)
				.map((ticket) => ticket._id);
			yield* runtime.database.run(async (db) => {
				await dropArrivals(db, partyId, ids);
				await markReady(db, partyId, ids, null);
			});
			const left = yield* runtime.tickets((collection) =>
				collection.findOne({ partyId })
			);
			if (!left) {
				emptied.push(partyId);
			}
		}
		return emptied;
	});

/**
 * Takes players out of the queue and calls off the missions ordered for them.
 * With `partyId` it is the whole party that leaves; without it, only these
 * players do, and the others of their party stay in line. `by` is the player
 * who chose to stop: if their match was ready, they declined it
 * (queue-conduct.ts). The others are not at fault. A member who chose to
 * leave alone is named to their party.
 */
export const dequeuePlayers = (
	runtime: QueueRuntime,
	steamIds: readonly string[],
	partyId: string | null,
	by: string | null = null
) =>
	Effect.gen(function* () {
		const now = yield* Clock.currentTimeMillis;
		const gone: StoredQueueTicket[] = [];
		// Before any ticket goes, so the party still waits on the match.
		if (by && steamIds.includes(by)) {
			yield* noteDecline(
				runtime,
				yield* runtime.tickets((collection) => collection.findOne({ _id: by })),
				now
			);
		}
		for (const steamId of steamIds) {
			const ticket = yield* runtime.tickets((collection) =>
				collection.findOne({ _id: steamId })
			);
			if (ticket) {
				yield* runtime.tickets((collection) =>
					collection.deleteOne({ _id: steamId })
				);
				gone.push(ticket);
			}
			runtime.answers.forget(steamId);
		}
		const keys = [...(partyId ? [partyId] : []), ...steamIds.map(soloKey)];
		// The players left the queue or their match. With no ticket they were in
		// neither (a mission under way after the holds were let go), and the
		// arrivals stay until the server says the mission ended.
		if (gone.length > 0) {
			if (partyId) {
				yield* runtime.forgetArrivals(partyId, steamIds);
			} else {
				keys.push(...(yield* leaveParties(runtime, gone)));
			}
			yield* runtime.callOffReady(steamIds, now);
		}
		const chose = partyId ? undefined : gone.find(({ _id }) => _id === by);
		if (chose?.partyId) {
			yield* tellQueueLeft(runtime, chose, "left", now);
		}
		// A mission a server still loads for these players alone is called off,
		// so the server is free for the next party.
		yield* callOffOrders(runtime, keys, now);
	});

/** Takes the player out of the queue. Answers the queue as a stranger sees it. */
export const leaveQueue = (runtime: QueueRuntime, steamId: string) =>
	Effect.gen(function* () {
		yield* dequeuePlayers(runtime, [steamId], null, steamId);
		return (yield* lookAtQueue(runtime, undefined)).status;
	});

/** Tells the party that a member is out of the queue. It never fails. */
const tellQueueLeft = (
	runtime: QueueRuntime,
	ticket: StoredQueueTicket,
	why: "joined_server" | "left",
	now: number
) =>
	runtime.database
		.run((db) =>
			notifyQueueLeft(
				db,
				{
					displayName: ticket.displayName,
					partyId: ticket.partyId ?? null,
					steamId: ticket._id,
					why,
				},
				new Date(now)
			)
		)
		.pipe(Effect.ignore);

/**
 * A merc may queue again while they are still on the server of their last
 * run. That server is kept on their ticket, and playing on there does not end
 * the search. Once it has not reported them for this long (longer than a map
 * change takes) they left it, and coming back is joining it.
 */
const PLAYING_GAP_MS = 120_000;
/** The time on the ticket is written at most this often. */
const PLAYING_WRITE_MS = 30_000;

const LIVE_MATCHES = "renown_live_matches";

/** The server each of these mercs is on now, by the live reports. */
export async function readPlaying(
	db: Db,
	steamIds: readonly string[],
	now: number
): Promise<ReadonlyMap<string, { seenAt: Date; serverId: string }>> {
	const matches = await db
		.collection<{ _id: string; steamIds: string[] }>(LIVE_MATCHES)
		.find({
			steamIds: { $in: [...steamIds] },
			syncedAt: { $gte: new Date(now - PLAYING_GAP_MS) },
		})
		.limit(steamIds.length)
		.toArray();
	return new Map(
		matches.flatMap((match) =>
			match.steamIds.map((steamId) => [
				steamId,
				{ seenAt: new Date(now), serverId: match._id },
			])
		)
	);
}

/** What a merc's presence on `serverId` means for their ticket. */
function presenceOn(
	ticket: StoredQueueTicket,
	serverId: string,
	now: number
): "joined" | "note" | "stay" {
	const { match, playing } = ticket;
	// On the server of their match, or done with one (queue-conduct.ts judges).
	if (match && (match.serverId === serverId || !hasHeldSlot(ticket, now))) {
		return "stay";
	}
	const age = playing ? now - playing.seenAt.getTime() : 0;
	if (playing?.serverId !== serverId || age >= PLAYING_GAP_MS) {
		return "joined";
	}
	return age >= PLAYING_WRITE_MS ? "note" : "stay";
}

/** The tickets of mercs on this server that something has to happen to. */
export const ticketsOnServer = (
	runtime: QueueRuntime,
	serverId: string,
	steamIds: readonly string[]
) =>
	Effect.gen(function* () {
		if (steamIds.length === 0) {
			return [];
		}
		const now = yield* Clock.currentTimeMillis;
		const tickets = yield* runtime.tickets((collection) =>
			collection
				.find({ _id: { $in: [...steamIds] } })
				.limit(steamIds.length)
				.toArray()
		);
		return tickets.flatMap((ticket) => {
			const presence = presenceOn(ticket, serverId, now);
			return presence === "stay" ? [] : [{ presence, ticket }];
		});
	});

/**
 * A game server reports who is on it. A queued merc who joined it straight
 * from the game, not for a match the queue made, leaves the queue: no match
 * is made for them while they play. Their party stays in line and is told. A
 * match that was ready elsewhere is declined, as when they leave it on the
 * site.
 */
export const leaveForServer = (
	runtime: QueueRuntime,
	serverId: string,
	steamIds: readonly string[]
) =>
	Effect.gen(function* () {
		const now = yield* Clock.currentTimeMillis;
		const found = yield* ticketsOnServer(runtime, serverId, steamIds);
		for (const { presence, ticket } of found) {
			if (presence === "note") {
				yield* runtime.tickets((collection) =>
					collection.updateOne(
						{ _id: ticket._id },
						{ $set: { playing: { seenAt: new Date(now), serverId } } }
					)
				);
				continue;
			}
			yield* noteDecline(runtime, ticket, now);
			yield* dequeuePlayers(runtime, [ticket._id], null);
			yield* tellQueueLeft(runtime, ticket, "joined_server", now);
		}
	});
