import type { PlaylistId } from "@renown/game-data";
import { canQueue } from "@renown/game-data";
import { Clock, Effect } from "effect";

import { ApiError } from "../errors";
import {
	hasHeldSlot,
	JOIN_SETTLE_MS,
	type StoredQueueTicket,
	ticketPlaylists,
} from "../matchmaking";
import { recordArrival } from "../party-arrivals";
import { conductGate, noteDecline, waitsOnReadyMatch } from "./queue-conduct";
import {
	type QueuePlayer,
	type QueueRequest,
	soloKey,
	TICKET_TTL_MS,
} from "./queue-model";
import type { QueueRuntime } from "./queue-runtime";
import { lookAtQueue, viewQueue } from "./queue-view";

/**
 * The refusal when no live server runs the playlist and none of the pool
 * can take it over, not even once its run ends: a queue would never end.
 */
export const NO_SERVER =
	"No server can run this playlist right now. Pick another one or try again later.";

/** Puts the player in the queue of a playlist, or moves their ticket. */
export const joinQueue = (
	runtime: QueueRuntime,
	player: QueuePlayer,
	playlistId: PlaylistId,
	joinInProgress = true
) =>
	Effect.gen(function* () {
		const { tickets } = runtime;
		const now = yield* Clock.currentTimeMillis;
		yield* conductGate(runtime, now, [player]);
		const { lobby } = yield* viewQueue(runtime, now, []);
		const playlist = lobby.playlists.find(
			(entry) => entry.playlistId === playlistId
		);
		if (!playlist) {
			return yield* Effect.fail(
				new ApiError({ message: "Unknown playlist", status: 404 })
			);
		}
		if (!canQueue(playlist)) {
			return yield* Effect.fail(
				new ApiError({
					message: NO_SERVER,
					status: 409,
				})
			);
		}

		yield* runtime.ensureIndexes;
		const existing = yield* tickets((collection) =>
			collection.findOne({ _id: player.steamId })
		);
		// Only a plain ticket for this one playlist keeps its place.
		const keepsPlace =
			existing?.playlistId === playlistId &&
			ticketPlaylists(existing).length === 1 &&
			!existing.partyId &&
			(existing.entryIds ?? []).length === 0 &&
			!(existing.match && !hasHeldSlot(existing, now));
		const refreshed = {
			displayName: player.displayName,
			expiresAt: new Date(now + TICKET_TTL_MS),
			joinInProgress,
			seenAt: new Date(now),
			userId: player.userId,
		};
		yield* tickets((collection) =>
			collection.updateOne(
				{ _id: player.steamId },
				{
					$set: keepsPlace
						? refreshed
						: {
								...refreshed,
								entryIds: null,
								joinedAt: new Date(now),
								match: null,
								partyId: null,
								// This route sends no pings: seated as before pings.
								pings: null,
								playlistId,
								playlistIds: null,
							},
				},
				{ upsert: true }
			)
		);
		// A new place in line: the match the player had is over.
		if (!keepsPlace) {
			yield* runtime.forgetArrivals(null, [player.steamId]);
		}
		return (yield* lookAtQueue(runtime, player.steamId)).status;
	});

/** Puts players in the queue together, for the missions they named. */
export const enqueuePlayers = (
	runtime: QueueRuntime,
	players: readonly QueuePlayer[],
	request: QueueRequest
) =>
	Effect.gen(function* () {
		const now = yield* Clock.currentTimeMillis;
		yield* conductGate(runtime, now, players);
		const { lobby } = yield* viewQueue(runtime, now, []);
		const playlistIds = request.playlistIds.filter((playlistId) => {
			const playlist = lobby.playlists.find(
				(entry) => entry.playlistId === playlistId
			);
			return playlist && canQueue(playlist);
		});
		const first = playlistIds[0];
		const leader = players[0];
		if (!(first && leader)) {
			return yield* Effect.fail(
				new ApiError({
					message: NO_SERVER,
					status: 409,
				})
			);
		}
		yield* runtime.ensureIndexes;
		// One time for the whole party, so its tickets stand together in line.
		const joinedAt = new Date(now);
		for (const player of players) {
			yield* runtime.tickets((collection) =>
				collection.updateOne(
					{ _id: player.steamId },
					{
						$set: {
							displayName: player.displayName,
							entryIds:
								request.entryIds.length > 0 ? [...request.entryIds] : null,
							expiresAt: new Date(now + TICKET_TTL_MS),
							joinInProgress: request.joinInProgress ?? true,
							joinedAt,
							match: null,
							partyId: request.partyId,
							// Each member's own limit (matchmaking-ping.ts).
							pingLimit: player.pingLimit ?? null,
							// Each member's latest pings (matchmaking-ping.ts).
							pings: player.pings ?? null,
							pingsAt: player.pings ? new Date(now) : null,
							playlistId: first,
							playlistIds,
							seenAt: new Date(now),
							userId: player.userId,
						},
					},
					{ upsert: true }
				)
			);
			runtime.answers.forget(player.steamId);
		}
		// The party queues again: the match it had is over.
		yield* runtime.forgetArrivals(
			request.partyId,
			players.map((player) => player.steamId)
		);
		return (yield* lookAtQueue(runtime, leader.steamId)).detail;
	});

/**
 * Takes players out of the queue and calls off the missions ordered for them.
 * `by` is the player who chose to stop: if their match was ready, they
 * declined it (queue-conduct.ts). The others are not at fault.
 */
export const dequeuePlayers = (
	runtime: QueueRuntime,
	steamIds: readonly string[],
	partyId: string | null,
	by: string | null = null
) =>
	Effect.gen(function* () {
		const { orders } = runtime;
		const now = yield* Clock.currentTimeMillis;
		let left = false;
		// Before any ticket goes, so the party still waits on the match.
		if (by && steamIds.includes(by)) {
			yield* noteDecline(
				runtime,
				yield* runtime.tickets((collection) => collection.findOne({ _id: by })),
				now
			);
		}
		for (const steamId of steamIds) {
			const deleted = yield* runtime.tickets((collection) =>
				collection.deleteOne({ _id: steamId })
			);
			left ||= deleted.deletedCount > 0;
			runtime.answers.forget(steamId);
		}
		// The party left the queue or its match. With no ticket it was in
		// neither (a mission under way after the holds were let go), and the
		// arrivals stay until the server says the mission ended.
		if (left) {
			yield* runtime.forgetArrivals(partyId, steamIds);
			yield* runtime.callOffReady(steamIds, now);
		}
		// A mission a server still loads for these players is called off, so
		// the server is free for the next party.
		const keys = [...(partyId ? [partyId] : []), ...steamIds.map(soloKey)];
		for (const key of keys) {
			const waiting = yield* orders((collection) =>
				collection.find({ partyId: key }).limit(10).toArray()
			);
			for (const order of waiting) {
				if (!order.fulfilledAt) {
					yield* orders((collection) =>
						collection.deleteOne({ _id: order._id })
					);
				}
			}
		}
	});

/** Takes the player out of the queue. Answers the queue as a stranger sees it. */
export const leaveQueue = (runtime: QueueRuntime, steamId: string) =>
	Effect.gen(function* () {
		const ticket = yield* runtime.tickets((collection) =>
			collection.findOne({ _id: steamId })
		);
		const now = yield* Clock.currentTimeMillis;
		// Leaving once the match is ready declines it (queue-conduct.ts).
		yield* noteDecline(runtime, ticket, now);
		yield* runtime.tickets((collection) =>
			collection.deleteOne({ _id: steamId })
		);
		if (ticket) {
			yield* runtime.forgetArrivals(ticket.partyId ?? null, [steamId]);
			yield* runtime.callOffReady([steamId], now);
		}
		return (yield* lookAtQueue(runtime, undefined)).status;
	});

/** Steam IDs a server is told of in each list, at most a full Big Squad. */
const INBOUND_MAX = 10;

/** The queue's roster for one game server, for its heartbeat answer. */
export interface ServerRoster {
	/** The mercs it waits for: not arrived yet. */
	inbound: string[];
	/** Every merc the queue holds a slot for on it, arrived or not. */
	queued: string[];
}

/**
 * The queue's roster for a game server: the mercs whose match on it is ready
 * (not still loading a mission) and whose slot is still held. `queued` is
 * all of them, `inbound` those the server has not seen arrive. The plugin
 * starts the wave by itself once everyone on it is in (renown/auto_ready.inc).
 */
export const serverRoster = (runtime: QueueRuntime, serverId: string) =>
	Effect.gen(function* () {
		const now = yield* Clock.currentTimeMillis;
		const held = yield* runtime.tickets((collection) =>
			collection
				.find({
					"match.expiresAt": { $gt: new Date(now) },
					"match.serverId": serverId,
				})
				.limit(INBOUND_MAX * 2)
				.toArray()
		);
		const ready = held.filter(
			(ticket) => hasHeldSlot(ticket, now) && !ticket.match.preparingSince
		);
		const roster: ServerRoster = {
			inbound: ready
				.filter((ticket) => waitsOnReadyMatch(ticket, now))
				.map((ticket) => ticket._id)
				.slice(0, INBOUND_MAX),
			queued: ready.map((ticket) => ticket._id).slice(0, INBOUND_MAX),
		};
		return roster;
	});

/** New ping facts for a player's ticket, if they have one. */
export const noteTicket = (
	runtime: QueueRuntime,
	steamId: string,
	fields: Pick<StoredQueueTicket, "pingLimit" | "pings" | "pingsAt">
) =>
	Effect.gen(function* () {
		yield* runtime.tickets((collection) =>
			collection.updateOne({ _id: steamId }, { $set: fields })
		);
		runtime.answers.forget(steamId);
	});

/**
 * A game server says the player arrived. The arrival is noted, so the end of
 * the hold is no missed match, and the held slot is let go a moment later,
 * when the server counts the player itself. On a ready slot, the time is
 * also kept on the player's party for the whole mission (party-arrivals.ts),
 * as the ticket goes once the hold is let go.
 */
export const noteArrival = (
	runtime: QueueRuntime,
	steamId: string,
	serverId: string
) =>
	Effect.gen(function* () {
		const { tickets } = runtime;
		const now = yield* Clock.currentTimeMillis;
		const ticket = yield* tickets((collection) =>
			collection.findOne({ _id: steamId })
		);
		if (
			!(ticket && hasHeldSlot(ticket, now)) ||
			ticket.match.serverId !== serverId ||
			ticket.match.arrivedAt
		) {
			return;
		}
		const settledAt = now + JOIN_SETTLE_MS;
		const expiresAt =
			ticket.match.expiresAt.getTime() <= settledAt
				? ticket.match.expiresAt
				: new Date(settledAt);
		// Only while the ticket still holds this slot: the player may have left
		// or moved the ticket in the meantime.
		const noted = yield* tickets((collection) =>
			collection.updateOne(
				{ _id: steamId, "match.serverId": serverId },
				{
					$set: {
						match: { ...ticket.match, arrivedAt: new Date(now), expiresAt },
					},
				}
			)
		);
		runtime.answers.forget(steamId);
		// Not while the server still loads the mission: the slot is not ready
		// and the party is not on its match yet.
		if (noted.matchedCount > 0 && !ticket.match.preparingSince) {
			yield* runtime.database.run((db) =>
				recordArrival(db, {
					at: new Date(now),
					partyId: ticket.partyId ?? null,
					serverId,
					steamId,
				})
			);
		}
	});
