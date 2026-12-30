import type {
	FleetState,
	LobbyPlaylist,
	PartyQueue,
	PlaylistId,
	QueueTicket,
} from "@renown/game-data";
import {
	LISTED_MERCS,
	MATCH_HOLD_MS,
	type PlaylistPlan,
	PREPARE_ETA_SECONDS,
	type StoredQueueTicket,
} from "./matchmaking-model";
import { groupTickets, hasHeldSlot } from "./matchmaking-crew";
export {
	CREW_HOLD_MAX_MS,
	JOIN_SETTLE_MS,
	MATCH_HOLD_MS,
	PARTY_WAIT_MS,
	PREPARE_ETA_SECONDS,
	PREPARE_MS,
	SEAT_FRESH_MS,
	TICKET_IDLE_MS,
} from "./matchmaking-model";
export type {
	PlanContext,
	PlaylistPlan,
	QueueSnapshot,
	Seat,
	StoredQueueMatch,
	StoredQueueTicket,
	StoredServerOrder,
} from "./matchmaking-model";
export {
	crewHold,
	crewRejoin,
	groupTickets,
	hasHeldSlot,
	heartbeatPlaylistId,
	heldCrew,
	queuePlaylistId,
	serverEntry,
	ticketPlaylists,
} from "./matchmaking-crew";
export type { CrewRejoin } from "./matchmaking-crew";
export { ticketsInLine } from "./matchmaking-line";
export { planPlaylist } from "./matchmaking-plan";

// The rules of the queue as pure functions: who waits, which live server has
// room, and who gets which slot. Nothing here reads the database or the clock.

/**
 * One playlist as the lobby shows it. `seated` says whether the seats of the
 * plan were written, so the numbers describe the queue after them.
 */
export function lobbyPlaylist(
	playlistId: PlaylistId,
	plan: PlaylistPlan,
	fleet: { etaSeconds: number | null; state: FleetState },
	seated: boolean
): LobbyPlaylist {
	return {
		etaSeconds: fleet.state === "starting" ? fleet.etaSeconds : null,
		fleet: fleet.state,
		openSlots: seated ? plan.openSlots - plan.seats.size : plan.openSlots,
		playlistId,
		pool: plan.pool,
		queued: seated ? plan.unseated.length : plan.waiting.length,
		servers: plan.servers,
	};
}

/**
 * A merc who queued from a server counts as still on it this long after it
 * last had them. The ticket notes that every 30 seconds (queue-leave.ts).
 */
const ON_SERVER_MS = 60_000;

/**
 * The ticket as its player sees it, after the seats of the plan are written.
 * This is the answer of the playlist queue, which knows no missions: a slot
 * on a server that still loads its mission reads as a server that starts.
 */
export function publicTicket(
	ticket: StoredQueueTicket,
	plan: PlaylistPlan,
	fleet: { etaSeconds: number | null; state: FleetState },
	now: number
): QueueTicket {
	const seat = plan.seats.get(ticket._id);
	const held = hasHeldSlot(ticket, now) ? ticket.match : undefined;
	const preparing = seat ? seat.preparing : Boolean(held?.preparingSince);
	let match: QueueTicket["match"] = null;
	if (seat && !preparing) {
		match = {
			connectAddress: seat.connectAddress,
			expiresAt: new Date(now + MATCH_HOLD_MS).toISOString(),
			label: seat.label,
			serverId: seat.serverId,
		};
	} else if (held && !preparing) {
		match = {
			connectAddress: held.connectAddress,
			expiresAt: held.expiresAt.toISOString(),
			label: held.label,
			serverId: held.serverId,
		};
	}
	const starting = !match && (preparing || fleet.state === "starting");
	let stage: QueueTicket["stage"] = "searching";
	if (match) {
		stage = "ready";
	} else if (starting) {
		stage = "starting";
	}
	let etaSeconds: number | null = null;
	if (preparing) {
		etaSeconds = PREPARE_ETA_SECONDS;
	} else if (starting) {
		etaSeconds = fleet.etaSeconds;
	}
	return {
		etaSeconds,
		joinedAt: ticket.joinedAt.toISOString(),
		match,
		mercs: plan.unseated
			.slice(0, LISTED_MERCS)
			.map((waiting) => waiting.displayName),
		onServer: now - (ticket.playing?.seenAt.getTime() ?? 0) < ON_SERVER_MS,
		playlistId: ticket.playlistId,
		position:
			match || preparing
				? 0
				: plan.unseated.findIndex((waiting) => waiting._id === ticket._id) + 1,
		stage,
	};
}

/** One playlist of a matchmaking pass: its plan and what its fleet does. */
export type PlannedPlaylist = {
	fleet: { etaSeconds: number | null; state: FleetState };
	plan: PlaylistPlan;
};

/**
 * The queue as a party member sees it, after the seats of the plans are
 * written. `plans` holds the playlists the ticket waits on.
 */
export function publicPartyQueue(
	ticket: StoredQueueTicket,
	plans: ReadonlyMap<PlaylistId, PlannedPlaylist>,
	now: number
): PartyQueue {
	const base = {
		entryIds: ticket.entryIds ?? [],
		joinedAt: ticket.joinedAt.toISOString(),
	};
	for (const { plan } of plans.values()) {
		const seat = plan.seats.get(ticket._id);
		if (seat) {
			return {
				...base,
				etaSeconds: seat.preparing ? PREPARE_ETA_SECONDS : null,
				match: {
					connectAddress: seat.preparing ? null : seat.connectAddress,
					entryId: seat.entryId,
					expiresAt: new Date(now + MATCH_HOLD_MS).toISOString(),
					inProgress: seat.inProgress,
					label: seat.label,
					location: seat.location,
					pingUrl: seat.pingUrl,
					serverId: seat.serverId,
				},
				position: 0,
				stage: seat.preparing ? "preparing" : "ready",
			};
		}
	}
	if (hasHeldSlot(ticket, now)) {
		const { match } = ticket;
		const since = match.preparingSince?.getTime();
		return {
			...base,
			etaSeconds:
				since === undefined
					? null
					: Math.max(5, PREPARE_ETA_SECONDS - Math.round((now - since) / 1000)),
			match: {
				connectAddress: since === undefined ? match.connectAddress : null,
				entryId: match.entryId ?? null,
				expiresAt: match.expiresAt.toISOString(),
				inProgress: match.inProgress ?? null,
				label: match.label,
				location: match.location ?? null,
				pingUrl: match.pingUrl ?? null,
				serverId: match.serverId,
			},
			position: 0,
			stage: since === undefined ? "ready" : "preparing",
		};
	}
	// The place in line counts parties, on the first playlist that still
	// lists the ticket.
	let position = 0;
	let etaSeconds: number | null = null;
	let starting = false;
	for (const { fleet, plan } of plans.values()) {
		const place =
			groupTickets(plan.unseated).findIndex((group) =>
				group.some((waiting) => waiting._id === ticket._id)
			) + 1;
		if (place > 0 && position === 0) {
			position = place;
		}
		if (place > 0 && fleet.state === "starting" && !starting) {
			starting = true;
			etaSeconds = fleet.etaSeconds;
		}
	}
	return {
		...base,
		etaSeconds,
		match: null,
		position,
		stage: starting ? "starting" : "searching",
	};
}
