import type {
	LobbyState,
	PartyPlaylistId,
	PartyRejoin,
	PlaylistId,
} from "@renown/game-data";
import { canQueue, teamSize } from "@renown/game-data";
import { Clock, Effect } from "effect";

import type { StoredServerHeartbeat } from "../domain";
import { isFresh } from "../lib/fresh";
import { noteLobby } from "../live-counts";
import {
	crewRejoin,
	hasHeldSlot,
	lobbyPlaylist,
	type PlannedPlaylist,
	type PlaylistPlan,
	planPlaylist,
	publicPartyQueue,
	publicTicket,
	type StoredQueueTicket,
	TICKET_IDLE_MS,
	ticketPlaylists,
} from "../matchmaking";
import { queueHolds } from "../matchmaking-crew";
import { isAsleep } from "../server-sleep";
import type { FleetStatus } from "./fleet";
import {
	conductOf,
	judgeOwnExpiredHold,
	settleMissedHolds,
} from "./queue-conduct";
import { type QueueLook, queueTuning, TICKET_TTL_MS } from "./queue-model";
import type { QueueRuntime } from "./queue-runtime";
import { settleOrders, writeSeats } from "./queue-seats";

/** One playlist of a matchmaking pass, before the servers to start are asked for. */
type Round = {
	awake: StoredServerHeartbeat[];
	dropIn: boolean;
	plan: PlaylistPlan;
	playlistId: PlaylistId;
	seats: boolean;
	seen: FleetStatus;
};

/**
 * The lobby from one snapshot. For the playlists of `seatFor`, the seats of
 * their plans are written first, and a server is requested for whoever is
 * left on all of them.
 */
export const viewQueue = (
	runtime: QueueRuntime,
	now: number,
	seatFor: readonly PlaylistId[]
) =>
	Effect.gen(function* () {
		const { limits } = runtime;
		const states = yield* runtime.playlistStates(now);
		const entriesOf = new Map(
			states.map((state) => [state.playlist.id, state.current.entries])
		);
		let snapshot = yield* runtime.readSnapshot(now);
		// Holds that ran out: missed matches are counted (queue-conduct.ts).
		yield* settleMissedHolds(runtime, now, snapshot.heartbeats);
		if (
			seatFor.length > 0 &&
			(yield* settleOrders(runtime, now, snapshot, entriesOf))
		) {
			snapshot = yield* runtime.readSnapshot(now);
		}
		const blockedNow = runtime.blocked.current(now);

		// What the fleet does for every playlist. Its servers form one pool,
		// so the fleet hears about every server that reports, private ones too.
		const seenOf = new Map<PlaylistId, FleetStatus>();
		// A server that went to sleep still shows its last report for a
		// while. Nobody is seated on it, on any playlist. Its row says so at
		// once, before the fleet reads Alchemy again (#1158).
		const asleep = new Set(
			snapshot.reports.filter(isAsleep).map((report) => report.serverId)
		);
		for (const state of states) {
			const seen = yield* runtime.fleetFor(
				state.playlist.id,
				snapshot.reports,
				false
			);
			seenOf.set(state.playlist.id, seen);
			for (const serverId of seen.asleep ?? []) {
				asleep.add(serverId);
			}
		}
		const heartbeats = snapshot.heartbeats.filter(
			(heartbeat) => !asleep.has(heartbeat.serverId)
		);
		const awake = snapshot.reports.filter(
			(report) => !asleep.has(report.serverId)
		);

		// First the slots on every playlist, so that a ticket that waits on
		// several of them is seated once, and a server somebody is seated on is
		// out of every later playlist, ordered over or not.
		const seatedIds = new Set<string>();
		const taken = new Set<string>();
		const rounds: Round[] = [];
		for (const state of states) {
			const playlistId = state.playlist.id;
			const seen = seenOf.get(playlistId) as FleetStatus;
			const plan = planPlaylist(playlistId, { ...snapshot, heartbeats }, now, {
				blocked: blockedNow,
				// Free-for-all Expeditions: any server, lowest ping.
				dropIn: state.playlist.dropIn === true,
				entries: state.current.entries,
				orders: snapshot.orders,
				skip: seatedIds,
				taken,
				// Big Squad: 10 seats, else 6, whatever a server reports; a
				// drop-in playlist: every seat it has.
				teamSize: teamSize({
					dropIn: state.playlist.dropIn,
					maxPlayers: state.playlist.maxPlayers,
					modifiers: state.current.modifiers,
				}),
			});
			const seats = seatFor.includes(playlistId);
			if (seats) {
				yield* writeSeats(runtime, now, playlistId, plan);
				for (const [steamId, seat] of plan.seats) {
					seatedIds.add(steamId);
					taken.add(seat.serverId);
				}
			}
			rounds.push({
				awake,
				dropIn: state.playlist.dropIn === true,
				plan,
				playlistId,
				seats,
				seen,
			});
		}

		// Then the servers to start. A ticket left over on several playlists
		// has one server started, on the first of them that can.
		const claimed = new Set<string>();
		const plans = new Map<PlaylistId, PlannedPlaylist>();
		const lobby: LobbyState["playlists"][number][] = [];
		// The mercs who wait, each once however many playlists they wait on.
		const waitingIds = new Set<string>();
		for (const round of rounds) {
			const { playlistId } = round;
			if (!round.seats) {
				lobby.push(lobbyPlaylist(playlistId, round.plan, round.seen, false));
				for (const ticket of round.plan.waiting) {
					waitingIds.add(ticket._id);
				}
				continue;
			}
			const unseated = round.plan.unseated.filter(
				(ticket) => !seatedIds.has(ticket._id)
			);
			for (const ticket of unseated) {
				waitingIds.add(ticket._id);
			}
			const plan = { ...round.plan, unseated };
			// A server is asked for only when a player is left over who waited
			// long enough and has starts left.
			const payer = unseated.find(
				(ticket) =>
					!claimed.has(ticket._id) &&
					!round.plan.awaiting.has(ticket._id) &&
					// A drop-in Join now is a click on purpose: no wait.
					(round.dropIn ||
						now - ticket.joinedAt.getTime() >= queueTuning.wakeAfterMs) &&
					limits.mayWakeFor(ticket._id, now)
			);
			// The server starts where the payer's whole group is within their
			// own ping limits (matchmaking-settings.ts).
			const group = payer
				? unseated.filter((ticket) =>
						payer.partyId
							? ticket.partyId === payer.partyId
							: ticket._id === payer._id
					)
				: [];
			const status = payer
				? yield* runtime.fleetFor(playlistId, round.awake, true, group)
				: round.seen;
			if (payer && status.woke) {
				const started = limits.noteWake(payer._id, now);
				yield* Effect.logInfo(
					`Started a server for ${playlistId}: ${started} in the last day`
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
		const state: LobbyState = {
			generatedAt: new Date(now).toISOString(),
			playlists: lobby,
		};
		// The slots held on each server, those given out just now too.
		const heldSlots = new Map<string, number>();
		for (const [serverId, hold] of queueHolds(snapshot.held, now)) {
			heldSlots.set(serverId, hold.count);
		}
		for (const round of rounds) {
			for (const { serverId } of round.seats ? round.plan.seats.values() : []) {
				heldSlots.set(serverId, (heldSlots.get(serverId) ?? 0) + 1);
			}
		}
		// The live counts follow every lobby worked out (live-counts.ts).
		noteLobby(state, waitingIds.size, heldSlots, now);
		return {
			lobby: state,
			plans,
			/** The server that holds a slot for a player's crew, if one does. */
			rejoinOf: (steamId: string | undefined): PartyRejoin | null => {
				const found = steamId
					? crewRejoin(
							steamId,
							snapshot.heartbeats,
							(playlistId) => entriesOf.get(playlistId) ?? [],
							now
						)
					: null;
				return found
					? {
							...found,
							expiresAt: found.expiresAt.toISOString(),
							playlistId: found.playlistId as PartyPlaylistId,
						}
					: null;
			},
		};
	});

/** What a pass answers someone who waits for nothing. */
type IdleView = {
	lobby: LobbyState;
	rejoinOf: (steamId: string | undefined) => PartyRejoin | null;
};

/**
 * The last pass for someone without a ticket, for everyone else without one:
 * each open tab asks every few seconds, and all of them see the same queue.
 */
export function makeIdleView() {
	let last: { at: number; view: IdleView } | undefined;
	return {
		/** The queue changed: the next look works it out again. */
		forget(): void {
			last = undefined;
		},
		recent(now: number): IdleView | undefined {
			return last && isFresh(last.at, now, queueTuning.lobbyMs)
				? last.view
				: undefined;
		},
		remember(now: number, view: IdleView): void {
			last = { at: now, view };
		},
	};
}

/** The answer of a look at the queue by someone without a ticket. */
const lookWithoutTicket = (
	runtime: QueueRuntime,
	now: number,
	steamId?: string,
	idle?: ReturnType<typeof makeIdleView>
) =>
	Effect.gen(function* () {
		let view = idle?.recent(now);
		if (!view) {
			view = yield* viewQueue(runtime, now, []);
			idle?.remember(now, view);
		}
		const { lobby, rejoinOf } = view;
		const rejoin = rejoinOf(steamId);
		const conduct = yield* conductOf(runtime, steamId, now);
		return {
			detail: { conduct, lobby, partyId: null, queue: null, rejoin },
			status: { conduct, lobby, rejoin, ticket: null },
		} satisfies QueueLook;
	});

/**
 * When the start failed that this ticket waited for: the server of every
 * playlist it is on did not come up, and no other server can take it.
 */
function startFailedAt(
	ticket: StoredQueueTicket,
	plans: ReadonlyMap<PlaylistId, PlannedPlaylist>,
	now: number
): number | undefined {
	if (hasHeldSlot(ticket, now)) {
		return;
	}
	let at: number | undefined;
	for (const [playlistId, { fleet, plan }] of plans) {
		const { failedAt } = fleet as FleetStatus;
		if (
			failedAt === undefined ||
			plan.seats.has(ticket._id) ||
			canQueue(lobbyPlaylist(playlistId, plan, fleet, true))
		) {
			return;
		}
		at = failedAt;
	}
	return at;
}

/**
 * One look at the queue for a player: keeps the ticket alive, runs a
 * matchmaking pass for its playlists, and answers in both shapes. Someone
 * without a ticket may get the pass of `idle`.
 */
export const lookAtQueue = (
	runtime: QueueRuntime,
	steamId: string | undefined,
	idle?: ReturnType<typeof makeIdleView>
) =>
	Effect.gen(function* () {
		const { tickets } = runtime;
		const now = yield* Clock.currentTimeMillis;
		const ticket = steamId
			? yield* tickets((collection) => collection.findOne({ _id: steamId }))
			: null;
		if (!ticket) {
			return yield* lookWithoutTicket(runtime, now, steamId, idle);
		}
		// This look may seat mercs: the others' last look is out of date.
		idle?.forget();
		// A hold that ended means the player joined or missed the slot. Either
		// way the ticket is done; a miss is counted (queue-conduct.ts).
		if (ticket.match && !hasHeldSlot(ticket, now)) {
			yield* judgeOwnExpiredHold(runtime, ticket, now);
			return yield* lookWithoutTicket(runtime, now, steamId);
		}
		const seenAt = new Date(now);
		yield* tickets((collection) =>
			collection.updateOne(
				{ _id: ticket._id },
				{
					$set: {
						closedAt: null,
						expiresAt: new Date(now + TICKET_TTL_MS),
						seenAt,
						slow: now - ticket.seenAt.getTime() > TICKET_IDLE_MS,
					},
				}
			)
		);
		const { lobby, plans, rejoinOf } = yield* viewQueue(
			runtime,
			now,
			ticketPlaylists(ticket)
		);
		const rejoin = rejoinOf(ticket._id);
		const conduct = yield* conductOf(runtime, ticket._id, now);
		// The pass may have changed the ticket: a mission came up, or its
		// load failed.
		const fresh =
			(yield* tickets((collection) =>
				collection.findOne({ _id: ticket._id })
			)) ?? ticket;
		const mine = { ...fresh, seenAt };
		// The playlist of a ticket can be turned off by an admin while its
		// player waits. Then nothing was seated.
		const seated =
			[...plans.values()].find(({ plan }) => plan.seats.has(mine._id)) ??
			plans.get(mine.playlistId) ??
			plans.values().next().value;
		const failedAt = startFailedAt(mine, plans, now);
		return {
			...(failedAt === undefined ? {} : { startFailedAt: failedAt }),
			detail: {
				conduct,
				lobby,
				partyId: mine.partyId ?? null,
				queue: seated ? publicPartyQueue(mine, plans, now) : null,
				rejoin,
			},
			status: {
				conduct,
				lobby,
				rejoin,
				ticket: seated
					? publicTicket(mine, seated.plan, seated.fleet, now)
					: null,
			},
		} satisfies QueueLook;
	});
