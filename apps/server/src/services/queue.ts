import { env } from "@renown/env/server";
import type {
	LobbyState,
	PartyQueue,
	PlaylistEntry,
	PlaylistId,
	QueueStatus,
} from "@renown/game-data";
import { canQueue, getPlaylistStates } from "@renown/game-data";
import { Clock, Context, Effect, Layer, Semaphore } from "effect";

import type { StoredServerHeartbeat } from "../domain";
import { ApiError, type DatabaseError } from "../errors";
import {
	hasHeldSlot,
	heartbeatPlaylistId,
	JOIN_SETTLE_MS,
	lobbyPlaylist,
	MATCH_HOLD_MS,
	type PlannedPlaylist,
	PREPARE_MS,
	type PlaylistPlan,
	planPlaylist,
	publicPartyQueue,
	publicTicket,
	type QueueSnapshot,
	type StoredQueueTicket,
	type StoredServerOrder,
	serverEntry,
	TICKET_IDLE_MS,
	ticketPlaylists,
} from "../matchmaking";
import { ORDER_TTL_MS, SERVER_ORDERS } from "../server-orders";
import { ONLINE_WINDOW_MS, readRenownConfig } from "../store";
import { type LiveServer, UncertainWake } from "./alchemy-fleet";
import { Database } from "./database";
import { Fleet, type FleetStatus } from "./fleet";

const TICKETS = "renown_queue_tickets";

/**
 * MongoDB removes a ticket this long after its last refresh. It is longer
 * than a hold, so a held slot outlives a closed browser tab.
 */
const TICKET_TTL_MS = 600_000;

/** The times and limits of the queue, as an object so that tests can change them. */
export const queueTuning = {
	/** The public lobby is worked out at most this often. */
	lobbyMs: 2000,
	/** A player can join, move and leave this often in ten seconds. */
	changesPerWindow: 6,
	/** One player can have this many servers started in a day. */
	playerWakesPerDay: 6,
	/** One player can have this many servers started in an hour. */
	playerWakesPerHour: 2,
	/**
	 * A player who asks again within this time gets the last answer. A browser
	 * asks every 4 seconds, so only a flood of requests meets this.
	 */
	statusMs: 1500,
	/**
	 * A server is started only for a player who waited this long. A start is
	 * billed for an hour, so a misclick must not cause one.
	 */
	wakeAfterMs: 8000,
};
const CHANGE_WINDOW_MS = 10_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** The same fleet failure is logged at most this often. */
const FLEET_LOG_EVERY_MS = 60_000;
/** Above this many remembered players the old entries are dropped. */
const MEMORY = 2000;
/**
 * An order whose party is gone is dropped this long after its mission came
 * up, so the server is free for the next party.
 */
const ORDER_IDLE_MS = 120_000;
/** A mission a server failed to load is not ordered from it for this long. */
const BLOCK_MS = 1_800_000;

/** The signed-in player behind a queue request. */
export type QueuePlayer = {
	displayName: string;
	steamId: string;
	userId: string;
};

/** What a party asks the queue for. */
export type QueueRequest = {
	/** The missions to wait for, best first. Empty means any mission. */
	entryIds: readonly string[];
	/** Set for a party of two or more: its tickets are seated together. */
	partyId: string | null;
	/** The playlists to wait on. */
	playlistIds: readonly PlaylistId[];
};

/** The queue as the party endpoints show it. */
export type QueueDetail = {
	lobby: LobbyState;
	/** The party the ticket was queued for, or null for a player alone. */
	partyId: string | null;
	queue: PartyQueue | null;
};

type Answer = { at: number; detail: QueueDetail; status: QueueStatus };

/**
 * The matchmaking queue. A player holds one ticket. Every time a player's
 * browser asks about its ticket, the queue seats the waiting players of the
 * ticket's playlists on live servers with room, oldest ticket first, and asks
 * the fleet for a server when players are left over.
 *
 * The tickets of a party are seated on one server. A ticket can name the
 * missions it waits for: it then gets a server that runs one of them, or an
 * empty server, which is told to load one (an order).
 *
 * A started server costs money, so a start has conditions: its player waited
 * a few seconds, has starts left for the hour and the day, and all players
 * together have starts left for the day.
 *
 * All changes run one at a time, so two requests can never hand out the same
 * slot. That holds for one API process, which is how Renown is deployed. The
 * counts of starts live in memory and begin again when the process restarts.
 */
export class Queue extends Context.Service<
	Queue,
	{
		/**
		 * A game server says the player arrived. The held slot is let go a
		 * moment later, when the server counts the player itself.
		 */
		arrived(
			steamId: string,
			serverId: string
		): Effect.Effect<void, DatabaseError>;
		/** Takes players out of the queue and frees their held slots. */
		dequeue(
			steamIds: readonly string[],
			partyId: string | null
		): Effect.Effect<void, DatabaseError>;
		/**
		 * The player's ticket as the party endpoints show it, and the lobby.
		 * It keeps the ticket alive and runs one matchmaking pass.
		 */
		detail(steamId: string): Effect.Effect<QueueDetail, DatabaseError>;
		/**
		 * Puts players in the queue together, for the missions they named.
		 * `by` is the player who asked, for the limit on queue requests.
		 */
		enqueue(
			by: string,
			players: readonly QueuePlayer[],
			request: QueueRequest
		): Effect.Effect<QueueDetail, ApiError | DatabaseError>;
		/** Puts the player in the queue of a playlist, or moves their ticket. */
		join(
			player: QueuePlayer,
			playlistId: PlaylistId
		): Effect.Effect<QueueStatus, ApiError | DatabaseError>;
		/** Takes the player out of the queue and frees a held slot. */
		leave(
			steamId: string
		): Effect.Effect<QueueStatus, ApiError | DatabaseError>;
		/** Every playlist as the lobby shows it. It changes nothing. */
		readonly lobby: Effect.Effect<LobbyState, DatabaseError>;
		/**
		 * The player's ticket and the lobby. It also keeps the ticket alive and
		 * runs one matchmaking pass for its playlists.
		 */
		status(
			steamId: string | undefined
		): Effect.Effect<QueueStatus, DatabaseError>;
	}
>()("renown/server/Queue") {
	static readonly layer = Layer.effect(
		Queue,
		Effect.gen(function* () {
			const database = yield* Database;
			const fleet = yield* Fleet;
			const oneAtATime = yield* Semaphore.make(1);
			const answers = new Map<string, Answer>();
			let lastLobby: { at: number; lobby: LobbyState } | undefined;
			let fleetLoggedAt = Number.NEGATIVE_INFINITY;
			let indexed = false;
			/** When each player joined, moved or left lately. */
			const changes = new Map<string, number[]>();
			/** When a server was started for each player in the last day. */
			const wakesBy = new Map<string, number[]>();
			/** When a server was started for anyone in the last day. */
			let wakes: number[] = [];
			/** `serverId:entryId` pairs that failed to load, and until when. */
			const blocked = new Map<string, number>();

			const recentOf = (
				memory: Map<string, number[]>,
				key: string,
				now: number,
				windowMs: number
			) => (memory.get(key) ?? []).filter((at) => now - at < windowMs);

			const note = (
				memory: Map<string, number[]>,
				key: string,
				now: number,
				windowMs: number
			) => {
				if (memory.size >= MEMORY) {
					for (const [other, times] of memory) {
						if (times.every((at) => now - at >= windowMs)) {
							memory.delete(other);
						}
					}
				}
				memory.set(key, [...recentOf(memory, key, now, windowMs), now]);
			};

			/** Whether a server may be started for this player now. */
			const mayWakeFor = (steamId: string, now: number) => {
				wakes = wakes.filter((at) => now - at < DAY_MS);
				if (wakes.length >= env.RENOWN_FLEET_DAILY_WAKES) {
					return false;
				}
				const mine = recentOf(wakesBy, steamId, now, DAY_MS);
				return (
					mine.length < queueTuning.playerWakesPerDay &&
					mine.filter((at) => now - at < HOUR_MS).length <
						queueTuning.playerWakesPerHour
				);
			};

			/** Counts a join, move or leave. False when the player sends too many. */
			const mayChange = (steamId: string, now: number) => {
				if (
					recentOf(changes, steamId, now, CHANGE_WINDOW_MS).length >=
					queueTuning.changesPerWindow
				) {
					return false;
				}
				note(changes, steamId, now, CHANGE_WINDOW_MS);
				return true;
			};

			const tickets = <A>(
				query: (collection: ReturnType<typeof ticketCollection>) => Promise<A>
			) => database.run((db) => query(ticketCollection(db)));

			const orders = <A>(
				query: (collection: ReturnType<typeof orderCollection>) => Promise<A>
			) => database.run((db) => query(orderCollection(db)));

			const readSnapshot = (now: number) =>
				Effect.all(
					{
						heartbeats: database.run((db) =>
							db
								.collection<StoredServerHeartbeat>("renown_server_heartbeats")
								.find({ syncedAt: { $gte: new Date(now - ONLINE_WINDOW_MS) } })
								.limit(100)
								.toArray()
						),
						held: tickets((collection) =>
							collection
								.find({ "match.expiresAt": { $gt: new Date(now) } })
								.limit(500)
								.toArray()
						),
						orders: orders((collection) =>
							collection.find({}).limit(200).toArray()
						),
						tickets: tickets((collection) =>
							collection
								.find({ seenAt: { $gte: new Date(now - TICKET_IDLE_MS) } })
								.sort({ joinedAt: 1 })
								.limit(500)
								.toArray()
						),
					},
					{ concurrency: "unbounded" }
				) satisfies Effect.Effect<
					QueueSnapshot & { orders: StoredServerOrder[] },
					DatabaseError
				>;

			/**
			 * What the fleet does for a playlist. A provider that fails is
			 * reported as busy: the queue keeps working on live servers.
			 */
			const fleetFor = (
				playlistId: PlaylistId,
				live: readonly LiveServer[],
				start: boolean
			) =>
				(start
					? fleet.start(playlistId, live)
					: fleet.status(playlistId, live)
				).pipe(
					Effect.catchTag("FleetError", (error) =>
						Effect.gen(function* () {
							const now = yield* Clock.currentTimeMillis;
							// A wake without a clear answer may be billed all the
							// same, so it counts as a start.
							const maybeWoke = start && error.cause instanceof UncertainWake;
							if (now - fleetLoggedAt >= FLEET_LOG_EVERY_MS) {
								fleetLoggedAt = now;
								yield* Effect.logWarning(
									"The fleet did not answer",
									error.cause
								);
							}
							return (
								maybeWoke
									? { etaSeconds: null, state: "starting", woke: true }
									: { etaSeconds: null, state: "busy" }
							) as FleetStatus;
						})
					)
				);

			const playlistStates = (now: number) =>
				Effect.map(readRenownConfig, (config) =>
					getPlaylistStates(new Date(now), config)
				).pipe(Effect.provideService(Database, database));

			/**
			 * Follows up on the orders. A server that reports its ordered
			 * mission lets the waiting party in. One that did not load it in
			 * time loses the order, and its party waits in line again. An order
			 * whose party left frees the server. Answers true when something
			 * changed.
			 */
			const settle = (
				now: number,
				snapshot: QueueSnapshot & { orders: readonly StoredServerOrder[] },
				entriesOf: ReadonlyMap<PlaylistId, readonly PlaylistEntry[]>
			) =>
				Effect.gen(function* () {
					let changed = false;
					const live = new Map(
						snapshot.orders.map((order) => [order._id, order])
					);
					for (const order of snapshot.orders) {
						const heartbeat = snapshot.heartbeats.find(
							(entry) => entry.serverId === order._id
						);
						if (!order.fulfilledAt) {
							const current = heartbeat
								? serverEntry(heartbeat, entriesOf.get(order.playlistId) ?? [])
								: undefined;
							if (
								heartbeat &&
								current?.id === order.entryId &&
								heartbeat.syncedAt.getTime() >= order.createdAt.getTime()
							) {
								const fulfilledAt = new Date(now);
								yield* orders((collection) =>
									collection.updateOne(
										{ _id: order._id },
										{ $set: { fulfilledAt } }
									)
								);
								live.set(order._id, { ...order, fulfilledAt });
								changed = true;
							} else if (now - order.createdAt.getTime() > PREPARE_MS) {
								yield* orders((collection) =>
									collection.deleteOne({ _id: order._id })
								);
								live.delete(order._id);
								blocked.set(`${order._id}:${order.entryId}`, now + BLOCK_MS);
								changed = true;
								yield* Effect.logWarning(
									`Server ${order._id} did not load ${order.entryId} in time`
								);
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
							yield* orders((collection) =>
								collection.deleteOne({ _id: order._id })
							);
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
						// The mission is up: the hold starts over, so the party has
						// the full time to join. Without an order the load failed,
						// and the ticket waits again with its place in line.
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
						answers.delete(ticket._id);
						changed = true;
					}
					return changed;
				});

			/**
			 * The lobby from one snapshot. For the playlists of `seatFor`, the
			 * seats of their plans are written first, and a server is requested
			 * for whoever is left on all of them.
			 */
			const view = (now: number, seatFor: readonly PlaylistId[]) =>
				Effect.gen(function* () {
					const states = yield* playlistStates(now);
					let snapshot = yield* readSnapshot(now);
					if (seatFor.length > 0) {
						const entriesOf = new Map(
							states.map((state) => [state.playlist.id, state.current.entries])
						);
						if (yield* settle(now, snapshot, entriesOf)) {
							snapshot = yield* readSnapshot(now);
						}
					}
					for (const [key, until] of blocked) {
						if (until <= now) {
							blocked.delete(key);
						}
					}
					const blockedNow = new Set(blocked.keys());

					// First the slots on every playlist, so that a ticket that
					// waits on several of them is seated once.
					const seatedIds = new Set<string>();
					const rounds: {
						awake: StoredServerHeartbeat[];
						plan: PlaylistPlan;
						playlistId: PlaylistId;
						seats: boolean;
						seen: FleetStatus;
					}[] = [];
					for (const state of states) {
						const playlistId = state.playlist.id;
						const reporting = snapshot.heartbeats.filter(
							(heartbeat) => heartbeatPlaylistId(heartbeat) === playlistId
						);
						const seen = yield* fleetFor(playlistId, reporting, false);
						// A server that went to sleep still shows its last report
						// for a while. Nobody is seated on it.
						const asleep = new Set(seen.asleep ?? []);
						const heartbeats = snapshot.heartbeats.filter(
							(heartbeat) => !asleep.has(heartbeat.serverId)
						);
						const plan = planPlaylist(
							playlistId,
							{ ...snapshot, heartbeats },
							now,
							{
								blocked: blockedNow,
								entries: state.current.entries,
								orders: snapshot.orders,
								skip: seatedIds,
							}
						);
						const seats = seatFor.includes(playlistId);
						if (seats) {
							yield* writeSeats(now, playlistId, plan);
							for (const steamId of plan.seats.keys()) {
								seatedIds.add(steamId);
							}
						}
						rounds.push({
							awake: reporting.filter(
								(heartbeat) => !asleep.has(heartbeat.serverId)
							),
							plan,
							playlistId,
							seats,
							seen,
						});
					}

					// Then the servers to start. A ticket left over on several
					// playlists has one server started, on the first of them
					// that can.
					const claimed = new Set<string>();
					const plans = new Map<PlaylistId, PlannedPlaylist>();
					const lobby: LobbyState["playlists"][number][] = [];
					for (const round of rounds) {
						const { playlistId } = round;
						if (!round.seats) {
							lobby.push(
								lobbyPlaylist(playlistId, round.plan, round.seen, false)
							);
							continue;
						}
						const unseated = round.plan.unseated.filter(
							(ticket) => !seatedIds.has(ticket._id)
						);
						const plan = { ...round.plan, unseated };
						// A server is asked for only when a player is left over who
						// waited long enough and has starts left.
						const payer = unseated.find(
							(ticket) =>
								!claimed.has(ticket._id) &&
								now - ticket.joinedAt.getTime() >= queueTuning.wakeAfterMs &&
								mayWakeFor(ticket._id, now)
						);
						const status = payer
							? yield* fleetFor(playlistId, round.awake, true)
							: round.seen;
						if (payer && status.woke) {
							wakes.push(now);
							note(wakesBy, payer._id, now, DAY_MS);
							yield* Effect.logInfo(
								`Started a server for ${playlistId}: ${wakes.length} in the last day`
							);
						}
						if (status.state === "starting") {
							for (const ticket of unseated) {
								claimed.add(ticket._id);
							}
						}
						plans.set(playlistId, { fleet: status, plan });
						lobby.push(lobbyPlaylist(playlistId, plan, status, true));
					}
					return {
						lobby: {
							generatedAt: new Date(now).toISOString(),
							playlists: lobby,
						} satisfies LobbyState,
						plans,
					};
				});

			/** Holds the slots of a plan, and orders the missions they need. */
			const writeSeats = (
				now: number,
				playlistId: PlaylistId,
				plan: PlaylistPlan
			) =>
				Effect.gen(function* () {
					const holdUntil = new Date(now + MATCH_HOLD_MS);
					const ordered = new Set<string>();
					for (const [steamId, seat] of plan.seats) {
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
											label: seat.label,
											playersAtHold: seat.players,
											preparingSince: seat.preparing ? new Date(now) : null,
											serverId: seat.serverId,
										},
									},
								}
							)
						);
						answers.delete(steamId);
						const entryId = seat.order?.[0];
						if (!(seat.order && entryId) || ordered.has(seat.serverId)) {
							continue;
						}
						ordered.add(seat.serverId);
						const wanted = seat.order;
						// A player alone gets a key too, so that leaving the queue
						// can call the order off.
						const partyId =
							plan.waiting.find((ticket) => ticket._id === steamId)?.partyId ??
							soloKey(steamId);
						yield* orders((collection) =>
							collection.updateOne(
								{ _id: seat.serverId },
								{
									$set: {
										createdAt: new Date(now),
										entryId,
										expiresAt: new Date(now + ORDER_TTL_MS),
										fulfilledAt: null,
										partyId,
										playlistId,
										wanted,
									},
								},
								{ upsert: true }
							)
						);
						yield* Effect.logInfo(
							`Ordered ${entryId} from server ${seat.serverId}`
						);
					}
				});

			/** The answer of a look at the queue by someone without a ticket. */
			const nobody = (now: number) =>
				Effect.map(view(now, []), ({ lobby }) => ({
					detail: { lobby, partyId: null, queue: null },
					status: { lobby, ticket: null },
				}));

			/**
			 * One look at the queue for a player: keeps the ticket alive, runs
			 * a matchmaking pass for its playlists, and answers in both shapes.
			 */
			const look = (steamId: string | undefined) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const ticket = steamId
						? yield* tickets((collection) =>
								collection.findOne({ _id: steamId })
							)
						: null;
					if (!ticket) {
						return yield* nobody(now);
					}
					// A hold that ended means the player joined or missed the slot.
					// Either way the ticket is done.
					if (ticket.match && !hasHeldSlot(ticket, now)) {
						yield* tickets((collection) =>
							collection.deleteOne({ _id: ticket._id })
						);
						return yield* nobody(now);
					}
					const seenAt = new Date(now);
					yield* tickets((collection) =>
						collection.updateOne(
							{ _id: ticket._id },
							{ $set: { expiresAt: new Date(now + TICKET_TTL_MS), seenAt } }
						)
					);
					const { lobby, plans } = yield* view(now, ticketPlaylists(ticket));
					// The pass may have changed the ticket: a mission came up, or
					// its load failed.
					const fresh =
						(yield* tickets((collection) =>
							collection.findOne({ _id: ticket._id })
						)) ?? ticket;
					const mine = { ...fresh, seenAt };
					// The playlist of a ticket can be turned off by an admin
					// while its player waits. Then nothing was seated.
					const seated =
						[...plans.values()].find(({ plan }) => plan.seats.has(mine._id)) ??
						plans.get(mine.playlistId) ??
						plans.values().next().value;
					return {
						detail: {
							lobby,
							partyId: mine.partyId ?? null,
							queue: seated ? publicPartyQueue(mine, plans, now) : null,
						},
						status: {
							lobby,
							ticket: seated
								? publicTicket(mine, seated.plan, seated.fleet, now)
								: null,
						},
					};
				});

			const ensureIndexes = Effect.gen(function* () {
				if (indexed) {
					return;
				}
				yield* tickets(async (collection) => {
					await collection.createIndex(
						{ expiresAt: 1 },
						{ expireAfterSeconds: 0 }
					);
					await collection.createIndex({ seenAt: 1 });
				});
				yield* orders((collection) =>
					collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
				);
				indexed = true;
			});

			const join = (player: QueuePlayer, playlistId: PlaylistId) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const { lobby } = yield* view(now, []);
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
								message: "No server is running this playlist right now",
								status: 409,
							})
						);
					}

					yield* ensureIndexes;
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
											playlistId,
											playlistIds: null,
										},
							},
							{ upsert: true }
						)
					);
					return (yield* look(player.steamId)).status;
				});

			const enqueue = (
				players: readonly QueuePlayer[],
				request: QueueRequest
			) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const { lobby } = yield* view(now, []);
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
								message: "No server is running these missions right now",
								status: 409,
							})
						);
					}
					yield* ensureIndexes;
					// One time for the whole party, so its tickets stand together
					// in line.
					const joinedAt = new Date(now);
					for (const player of players) {
						yield* tickets((collection) =>
							collection.updateOne(
								{ _id: player.steamId },
								{
									$set: {
										displayName: player.displayName,
										entryIds:
											request.entryIds.length > 0 ? [...request.entryIds] : null,
										expiresAt: new Date(now + TICKET_TTL_MS),
										joinedAt,
										match: null,
										partyId: request.partyId,
										playlistId: first,
										playlistIds,
										seenAt: new Date(now),
										userId: player.userId,
									},
								},
								{ upsert: true }
							)
						);
						answers.delete(player.steamId);
					}
					return (yield* look(leader.steamId)).detail;
				});

			const dequeue = (steamIds: readonly string[], partyId: string | null) =>
				Effect.gen(function* () {
					for (const steamId of steamIds) {
						yield* tickets((collection) =>
							collection.deleteOne({ _id: steamId })
						);
						answers.delete(steamId);
					}
					// A mission a server still loads for these players is called
					// off, so the server is free for the next party.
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

			const leave = (steamId: string) =>
				Effect.gen(function* () {
					yield* tickets((collection) =>
						collection.deleteOne({ _id: steamId })
					);
					return (yield* look(undefined)).status;
				});

			const arrived = (steamId: string, serverId: string) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const ticket = yield* tickets((collection) =>
						collection.findOne({ _id: steamId })
					);
					const settledAt = now + JOIN_SETTLE_MS;
					if (
						!(ticket && hasHeldSlot(ticket, now)) ||
						ticket.match.serverId !== serverId ||
						ticket.match.expiresAt.getTime() <= settledAt
					) {
						return;
					}
					// Only while the ticket still holds this slot: the player may
					// have left or moved the ticket in the meantime.
					yield* tickets((collection) =>
						collection.updateOne(
							{ _id: steamId, "match.serverId": serverId },
							{
								$set: {
									match: { ...ticket.match, expiresAt: new Date(settledAt) },
								},
							}
						)
					);
					answers.delete(steamId);
				});

			const remember = (steamId: string, now: number, answer: Answer) => {
				if (answers.size >= MEMORY) {
					for (const [key, entry] of answers) {
						if (now - entry.at >= queueTuning.statusMs) {
							answers.delete(key);
						}
					}
				}
				answers.set(steamId, answer);
				return answer;
			};
			const recent = (steamId: string, now: number) => {
				const entry = answers.get(steamId);
				return entry && now - entry.at < queueTuning.statusMs
					? entry
					: undefined;
			};

			/** Refuses a player who joins, moves and leaves in a flood. */
			const counted = (steamId: string) =>
				Effect.gen(function* () {
					if (!mayChange(steamId, yield* Clock.currentTimeMillis)) {
						return yield* Effect.fail(
							new ApiError({
								message: "Too many queue requests. Wait a moment.",
								status: 429,
							})
						);
					}
				});

			/**
			 * One player cannot hold up the queue by asking in a flood: an
			 * answer is reused for a moment, both before and after the wait
			 * for a turn.
			 */
			const throttledLook = (steamId: string | undefined) =>
				Effect.gen(function* () {
					if (!steamId) {
						return yield* oneAtATime.withPermits(1)(look(undefined));
					}
					const asked = yield* Clock.currentTimeMillis;
					const before = recent(steamId, asked);
					if (before) {
						return before;
					}
					return yield* oneAtATime.withPermits(1)(
						Effect.gen(function* () {
							const now = yield* Clock.currentTimeMillis;
							return (
								recent(steamId, now) ??
								remember(steamId, now, { at: now, ...(yield* look(steamId)) })
							);
						})
					);
				});

			return Queue.of({
				// Not one at a time with the rest: a game server must not wait
				// for a matchmaking pass, and this only shortens one hold.
				arrived,
				dequeue: (steamIds, partyId) =>
					oneAtATime.withPermits(1)(dequeue(steamIds, partyId)),
				detail: (steamId) =>
					Effect.map(throttledLook(steamId), (answer) => answer.detail),
				enqueue: (by, players, request) =>
					Effect.andThen(
						counted(by),
						oneAtATime.withPermits(1)(enqueue(players, request))
					),
				join: (player, playlistId) =>
					Effect.andThen(
						counted(player.steamId),
						oneAtATime.withPermits(1)(
							Effect.gen(function* () {
								answers.delete(player.steamId);
								return yield* join(player, playlistId);
							})
						)
					),
				leave: (steamId) =>
					Effect.andThen(
						counted(steamId),
						oneAtATime.withPermits(1)(
							Effect.gen(function* () {
								answers.delete(steamId);
								const answer = yield* leave(steamId);
								answers.delete(steamId);
								return answer;
							})
						)
					),
				lobby: Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					if (lastLobby && now - lastLobby.at < queueTuning.lobbyMs) {
						return lastLobby.lobby;
					}
					const { lobby } = yield* view(now, []);
					lastLobby = { at: now, lobby };
					return lobby;
				}),
				status: (steamId) =>
					Effect.map(throttledLook(steamId), (answer) => answer.status),
			});
		})
	);
}

type Db = Parameters<Parameters<Database["Service"]["run"]>[0]>[0];

/** The key of the order placed for a player who queued alone. */
function soloKey(steamId: string): string {
	return `solo:${steamId}`;
}

function ticketCollection(db: Db) {
	return db.collection<StoredQueueTicket>(TICKETS);
}

function orderCollection(db: Db) {
	return db.collection<StoredServerOrder>(SERVER_ORDERS);
}
