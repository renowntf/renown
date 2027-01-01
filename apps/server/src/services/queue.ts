import type {
	LobbyState,
	PlaylistId,
	QueueStatus,
	RegionPingMap,
} from "@renown/game-data";
import { Clock, Context, Effect, Layer, Semaphore } from "effect";

import { ApiError, type DatabaseError } from "../errors";
import { isFresh } from "../lib/fresh";
import { Database } from "./database";
import { Fleet } from "./fleet";
import {
	type QueueDetail,
	type QueuePlayer,
	type QueueRequest,
	queueTuning,
} from "./queue-model";
import {
	dequeuePlayers,
	leaveForServer,
	leaveQueue,
	ticketsOnServer,
} from "./queue-leave";
import { lookOrGiveUp } from "./queue-give-up";
import { makeQueueRuntime } from "./queue-runtime";
import {
	enqueuePlayers,
	joinQueue,
	noteArrival,
	noteTicket,
	queuedOf,
	type ServerRoster,
	serverRoster,
} from "./queue-tickets";
import { lookAtQueue, makeIdleView, viewQueue } from "./queue-view";

export type { QueueDetail, QueuePlayer, QueueRequest } from "./queue-model";
export { queueTuning } from "./queue-model";
export type { ServerRoster } from "./queue-tickets";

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
 *
 * The parts live in their own modules: queue-model.ts (types and tuning),
 * queue-memory.ts (in-memory limits), queue-runtime.ts (shared reads),
 * queue-seats.ts (holds and orders), queue-view.ts (one matchmaking pass),
 * queue-tickets.ts (changes to tickets) and queue-leave.ts (the ways out).
 */
export class Queue extends Context.Service<
	Queue,
	{
		/**
		 * Runs `work` in the queue's turn, so no party is seated while it runs
		 * (private-server-store.ts takes a server this way). Keep it short:
		 * every other change to the queue waits for it.
		 */
		alone<A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R>;
		/**
		 * A game server says the player arrived. The held slot is let go a
		 * moment later, when the server counts the player itself. On a ready
		 * slot the time is kept on the party for the whole mission
		 * (party-arrivals.ts).
		 */
		arrived(
			steamId: string,
			serverId: string
		): Effect.Effect<void, DatabaseError>;
		/**
		 * Takes players out of the queue and frees their held slots: the whole
		 * party with `partyId`, else only these players. `by` is the player
		 * who chose to stop: a ready match they leave counts as declined
		 * (queue-conduct.ts).
		 */
		dequeue(
			steamIds: readonly string[],
			partyId: string | null,
			by?: string | null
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
		/**
		 * Puts the player in the queue of a playlist, or moves their ticket.
		 * `joinInProgress` false keeps them out of runs in progress.
		 */
		join(
			player: QueuePlayer,
			playlistId: PlaylistId,
			joinInProgress?: boolean
		): Effect.Effect<QueueStatus, ApiError | DatabaseError>;
		/** Takes the player out of the queue and frees a held slot. */
		leave(
			steamId: string
		): Effect.Effect<QueueStatus, ApiError | DatabaseError>;
		/** Which of these players hold a place in the queue. */
		queued(
			steamIds: readonly string[]
		): Effect.Effect<ReadonlySet<string>, DatabaseError>;
		/**
		 * The queue's roster for a game server: every merc whose match on it
		 * is ready and whose slot is held (`queued`), and those of them who
		 * have not arrived (`inbound`). The server waits for them and then
		 * starts the wave by itself (plugin renown/inbound.inc and
		 * renown/auto_ready.inc). It changes nothing.
		 */
		roster(serverId: string): Effect.Effect<ServerRoster, DatabaseError>;
		/**
		 * A game server reports the mercs on it. One who queued and then joined
		 * it straight from the game, with no match there, leaves the queue and
		 * their party is told (queue-leave.ts).
		 */
		onServer(
			serverId: string,
			steamIds: readonly string[]
		): Effect.Effect<void, DatabaseError>;
		/**
		 * The player's page is closing: their party does not wait for them
		 * once they are quiet (matchmaking-line.ts). The next ask undoes it.
		 */
		closed(steamId: string): Effect.Effect<void, DatabaseError>;
		/** Every playlist as the lobby shows it. It changes nothing. */
		readonly lobby: Effect.Effect<LobbyState, DatabaseError>;
		/**
		 * The player's latest pings for their ticket, if they have one. The
		 * caller checks them and how often they come (routes/party.ts).
		 */
		notePings(
			steamId: string,
			pings: RegionPingMap
		): Effect.Effect<void, DatabaseError>;
		/** The player's new ping limit for their ticket, if they have one. */
		notePingLimit(
			steamId: string,
			pingLimit: number | null
		): Effect.Effect<void, DatabaseError>;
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
			const runtime = makeQueueRuntime(yield* Database, yield* Fleet);
			const { answers } = runtime;
			const oneAtATime = yield* Semaphore.make(1);
			const serial = oneAtATime.withPermits(1);
			const idle = makeIdleView();
			/** A change to the queue, in its turn. No look from before it is
			 * answered while it runs or after it. */
			const changing = <A, E, R>(work: Effect.Effect<A, E, R>) =>
				serial(
					Effect.suspend(() => {
						idle.forget();
						return work;
					}).pipe(Effect.ensuring(Effect.sync(idle.forget)))
				);
			let lastLobby: { at: number; lobby: LobbyState } | undefined;

			/** Refuses a player who joins, moves and leaves in a flood. */
			const counted = (steamId: string) =>
				Effect.gen(function* () {
					if (
						!runtime.limits.mayChange(steamId, yield* Clock.currentTimeMillis)
					) {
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
						return yield* serial(lookAtQueue(runtime, undefined, idle));
					}
					const before = answers.recent(
						steamId,
						yield* Clock.currentTimeMillis
					);
					if (before) {
						return before;
					}
					return yield* serial(
						Effect.gen(function* () {
							const now = yield* Clock.currentTimeMillis;
							return (
								answers.recent(steamId, now) ??
								answers.remember(steamId, now, {
									at: now,
									...(yield* lookOrGiveUp(runtime, steamId, idle)),
								})
							);
						})
					);
				});

			return Queue.of({
				alone: (work) => changing(work),
				// Not one at a time with the rest: a game server must not wait
				// for a matchmaking pass, and this only shortens one hold.
				arrived: (steamId, serverId) => noteArrival(runtime, steamId, serverId),
				closed: (steamId) =>
					serial(
						Effect.flatMap(Clock.currentTimeMillis, (now) =>
							noteTicket(runtime, steamId, { closedAt: new Date(now) })
						)
					),
				dequeue: (steamIds, partyId, by) =>
					changing(dequeuePlayers(runtime, steamIds, partyId, by ?? null)),
				detail: (steamId) =>
					Effect.map(throttledLook(steamId), (answer) => answer.detail),
				enqueue: (by, players, request) =>
					Effect.andThen(
						counted(by),
						changing(enqueuePlayers(runtime, players, request))
					),

				join: (player, playlistId, joinInProgress) =>
					Effect.andThen(
						counted(player.steamId),
						changing(
							Effect.suspend(() => {
								answers.forget(player.steamId);
								return joinQueue(runtime, player, playlistId, joinInProgress);
							})
						)
					),
				leave: (steamId) =>
					Effect.andThen(
						counted(steamId),
						changing(
							Effect.gen(function* () {
								answers.forget(steamId);
								const answer = yield* leaveQueue(runtime, steamId);
								answers.forget(steamId);
								return answer;
							})
						)
					),
				lobby: Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					if (lastLobby && isFresh(lastLobby.at, now, queueTuning.lobbyMs)) {
						return lastLobby.lobby;
					}
					const { lobby } = yield* viewQueue(runtime, now, []);
					lastLobby = { at: now, lobby };
					return lobby;
				}),
				notePingLimit: (steamId, pingLimit) =>
					serial(noteTicket(runtime, steamId, { pingLimit })),
				notePings: (steamId, pings) =>
					serial(
						Effect.flatMap(Clock.currentTimeMillis, (now) =>
							noteTicket(runtime, steamId, { pings, pingsAt: new Date(now) })
						)
					),
				// The first look is outside the turn: servers report every few
				// seconds, and hardly any report changes a ticket.
				onServer: (serverId, steamIds) =>
					Effect.flatMap(
						ticketsOnServer(runtime, serverId, steamIds),
						(found) =>
							found.length > 0
								? changing(
										leaveForServer(
											runtime,
											serverId,
											found.map(({ ticket }) => ticket._id)
										)
									)
								: Effect.void
					),
				queued: (steamIds) => queuedOf(runtime, steamIds),
				roster: (serverId) => serverRoster(runtime, serverId),
				status: (steamId) =>
					Effect.map(throttledLook(steamId), (answer) => answer.status),
			});
		})
	);
}
