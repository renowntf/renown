import type { PlaylistEntry, PlaylistId } from "@renown/game-data";
import { Effect } from "effect";

import type { StoredServerHeartbeat } from "../domain";
import {
	hasHeldSlot,
	MATCH_HOLD_MS,
	type PlaylistPlan,
	PREPARE_MS,
	type QueueSnapshot,
	queuePlaylistId,
	type StoredServerOrder,
	serverEntry,
} from "../matchmaking";
import { pushQueueChange } from "../queue-push";
import { ORDER_TTL_MS } from "../server-orders";
import { waitsOnReadyMatch } from "./queue-conduct";
import { ORDER_IDLE_MS, soloKey, TICKET_TTL_MS } from "./queue-model";
import type { QueueRuntime } from "./queue-runtime";

/**
 * Lets go of the ready matches on servers that stopped reporting: they
 * crashed or went offline, so nobody can join (#909). The merc searches on
 * with their place in line, and the notice of the match closes. `reports` are
 * all servers heard from in ONLINE_WINDOW_MS, long enough for a map change. A
 * merc who arrived was on the server, and their slot goes by itself.
 */
const letGoOfGone = (
	runtime: QueueRuntime,
	now: number,
	snapshot: Pick<QueueSnapshot, "held"> & {
		reports: readonly StoredServerHeartbeat[];
	}
) =>
	Effect.gen(function* () {
		const reporting = new Set(snapshot.reports.map(({ serverId }) => serverId));
		const freed: string[] = [];
		for (const ticket of snapshot.held) {
			if (
				!waitsOnReadyMatch(ticket, now) ||
				!ticket.match ||
				reporting.has(ticket.match.serverId)
			) {
				continue;
			}
			const { expiresAt, serverId } = ticket.match;
			// Only this very match: the merc may have arrived or left meanwhile.
			const { matchedCount } = yield* runtime.tickets((collection) =>
				collection.updateOne(
					{
						_id: ticket._id,
						"match.expiresAt": expiresAt,
						"match.serverId": serverId,
					},
					{ $set: { expiresAt: new Date(now + TICKET_TTL_MS), match: null } }
				)
			);
			if (matchedCount === 0) {
				continue;
			}
			freed.push(ticket._id);
			runtime.answers.forget(ticket._id);
			pushQueueChange([ticket._id]);
			yield* Effect.logWarning(
				`Server ${serverId} stopped reporting: a merc matched to it is back in line`
			);
		}
		if (freed.length > 0) {
			yield* runtime.callOffReady(freed, now);
		}
		return freed.length > 0;
	});

/**
 * Follows up on the orders. A server that reports its ordered mission lets
 * the waiting party in. One that did not load it in time loses the order,
 * and its party waits in line again. So does the party of a mission that left
 * the schedule since the order: no server is told to load that one. An order
 * whose party left frees the server. A ready match on a server that is gone is
 * let go too. Answers true when something changed.
 */
export const settleOrders = (
	runtime: QueueRuntime,
	now: number,
	snapshot: QueueSnapshot & {
		orders: readonly StoredServerOrder[];
		reports: readonly StoredServerHeartbeat[];
	},
	entriesOf: ReadonlyMap<PlaylistId, readonly PlaylistEntry[]>
) =>
	Effect.gen(function* () {
		const { orders, tickets } = runtime;
		let changed = false;
		const live = new Map(snapshot.orders.map((order) => [order._id, order]));
		for (const order of snapshot.orders) {
			const heartbeat = snapshot.heartbeats.find(
				(entry) => entry.serverId === order._id
			);
			if (!order.fulfilledAt) {
				const entries = entriesOf.get(order.playlistId) ?? [];
				const current = heartbeat ? serverEntry(heartbeat, entries) : undefined;
				const loadable = entries.some((entry) => entry.id === order.entryId);
				if (
					heartbeat &&
					queuePlaylistId(heartbeat) === order.playlistId &&
					current?.id === order.entryId &&
					heartbeat.syncedAt.getTime() >= order.createdAt.getTime()
				) {
					const fulfilledAt = new Date(now);
					yield* orders((collection) =>
						collection.updateOne({ _id: order._id }, { $set: { fulfilledAt } })
					);
					live.set(order._id, { ...order, fulfilledAt });
					changed = true;
				} else if (!loadable || now - order.createdAt.getTime() > PREPARE_MS) {
					yield* orders((collection) =>
						collection.deleteOne({ _id: order._id })
					);
					live.delete(order._id);
					changed = true;
					if (loadable) {
						runtime.blocked.add(order._id, order.entryId, now);
						yield* Effect.logWarning(
							`Server ${order._id} did not load ${order.entryId} in time`
						);
					}
				}
				continue;
			}
			const holds = snapshot.held.some(
				(ticket) =>
					hasHeldSlot(ticket, now) && ticket.match.serverId === order._id
			);
			if (
				!(holds || (heartbeat && heartbeat.players > 0)) &&
				now - order.fulfilledAt.getTime() > ORDER_IDLE_MS
			) {
				yield* orders((collection) => collection.deleteOne({ _id: order._id }));
				live.delete(order._id);
				changed = true;
			}
		}
		for (const ticket of snapshot.held) {
			if (!(hasHeldSlot(ticket, now) && ticket.match.preparingSince)) {
				continue;
			}
			const { match } = ticket;
			const order = live.get(match.serverId);
			if (order && !order.fulfilledAt) {
				continue;
			}
			const players = snapshot.heartbeats.find(
				(entry) => entry.serverId === match.serverId
			)?.players;
			// The mission is up: the hold starts over, so the party has the full
			// time to join. Without an order the load failed, and the ticket
			// waits again with its place in line.
			yield* tickets((collection) =>
				collection.updateOne(
					{ _id: ticket._id, "match.serverId": match.serverId },
					{
						$set: {
							expiresAt: new Date(now + TICKET_TTL_MS),
							match: order
								? {
										...match,
										expiresAt: new Date(now + MATCH_HOLD_MS),
										playersAtHold: Math.max(0, Math.trunc(players ?? 0)),
										preparingSince: null,
									}
								: null,
						},
					}
				)
			);
			runtime.answers.forget(ticket._id);
			pushQueueChange([ticket._id]);
			changed = true;
			if (order) {
				yield* runtime.tellReady(
					ticket._id,
					match,
					new Date(now + MATCH_HOLD_MS),
					now
				);
			}
		}
		const freed = yield* letGoOfGone(runtime, now, snapshot);
		return changed || freed;
	});

/**
 * Holds the slots of a plan, and orders the missions they need. A party
 * matched now has a new match: the arrivals of the one before go, and its
 * members ready up again for the next.
 */
export const writeSeats = (
	runtime: QueueRuntime,
	now: number,
	playlistId: PlaylistId,
	plan: PlaylistPlan
) =>
	Effect.gen(function* () {
		const { orders, tickets } = runtime;
		const holdUntil = new Date(now + MATCH_HOLD_MS);
		const ordered = new Set<string>();
		// The players matched now, by party (null: players alone).
		const matched = new Map<string | null, string[]>();
		for (const [steamId, seat] of plan.seats) {
			const partyId =
				plan.waiting.find((ticket) => ticket._id === steamId)?.partyId ?? null;
			matched.set(partyId, [...(matched.get(partyId) ?? []), steamId]);
			yield* tickets((collection) =>
				collection.updateOne(
					{ _id: steamId },
					{
						$set: {
							expiresAt: new Date(now + TICKET_TTL_MS),
							match: {
								connectAddress: seat.connectAddress,
								entryId: seat.entryId,
								expiresAt: holdUntil,
								inProgress: seat.inProgress,
								label: seat.label,
								location: seat.location,
								pingUrl: seat.pingUrl,
								playersAtHold: seat.players,
								preparingSince: seat.preparing ? new Date(now) : null,
								serverId: seat.serverId,
							},
						},
					}
				)
			);
			runtime.answers.forget(steamId);
			pushQueueChange([steamId]);
			// The match is ready unless the server loads the mission first.
			if (!seat.preparing) {
				yield* runtime.tellReady(steamId, seat, holdUntil, now);
			}
			const entryId = seat.order?.[0];
			if (!(seat.order && entryId) || ordered.has(seat.serverId)) {
				continue;
			}
			ordered.add(seat.serverId);
			const wanted = seat.order;
			// A player alone gets a key too, so that leaving the queue can
			// call the order off.
			const owner = partyId ?? soloKey(steamId);
			// The server is already loading this mission: the order keeps its
			// time, so the server does not start the load over (#90).
			const kept = yield* orders((collection) =>
				collection.updateOne(
					{ _id: seat.serverId, entryId, fulfilledAt: null, playlistId },
					{
						$set: {
							expiresAt: new Date(now + ORDER_TTL_MS),
							partyId: owner,
							wanted,
						},
					}
				)
			);
			if (kept.matchedCount > 0) {
				continue;
			}
			yield* orders((collection) =>
				collection.updateOne(
					{ _id: seat.serverId },
					{
						$set: {
							createdAt: new Date(now),
							entryId,
							expiresAt: new Date(now + ORDER_TTL_MS),
							fulfilledAt: null,
							partyId: owner,
							playlistId,
							wanted,
						},
					},
					{ upsert: true }
				)
			);
			yield* Effect.logInfo(`Ordered ${entryId} from server ${seat.serverId}`);
		}
		for (const [partyId, steamIds] of matched) {
			yield* runtime.forgetArrivals(partyId, steamIds);
			if (partyId) {
				yield* runtime.spendReady(partyId, steamIds);
			}
		}
	});
