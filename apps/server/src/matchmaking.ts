import type {
	FleetState,
	LobbyPlaylist,
	PartyQueue,
	PlaylistEntry,
	PlaylistId,
	QueueTicket,
} from "@renown/game-data";
import { isPlaylistId, missionKey } from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";

// The rules of the queue as pure functions: who waits, which live server has
// room, and who gets which slot. Nothing here reads the database or the clock.

/**
 * How long a held slot waits for its player to join the server. A cold start
 * of TF2 and the map download take a few minutes.
 */
export const MATCH_HOLD_MS = 300_000;

/**
 * Once the game server says the player arrived, the hold lasts this much
 * longer: the player still picks a team, and the server counts players on a
 * team in its next report, which comes every 30 seconds.
 */
export const JOIN_SETTLE_MS = 45_000;

/**
 * A ticket nobody refreshed for this long is passed over: it gets no slot and
 * no server is started for it. It keeps its place for when its browser asks
 * again, until the database drops it.
 */
export const TICKET_IDLE_MS = 30_000;

/**
 * Players are seated only on a server that reported this recently. A server
 * reports every 30 seconds, so one that missed two reports may be gone.
 */
export const SEAT_FRESH_MS = 75_000;

/**
 * How long a server gets to load the mission a party was seated for. After
 * that the slots are let go and the party waits again.
 */
export const PREPARE_MS = 150_000;

/** What a waiting player is told a mission load takes, in seconds. */
export const PREPARE_ETA_SECONDS = 45;

/** How many waiting mercs a ticket lists by name. */
const LISTED_MERCS = 10;

export type StoredQueueMatch = {
	connectAddress: string;
	/** The mission the slot is for, when the queue knows it. */
	entryId?: string | null;
	expiresAt: Date;
	label: string;
	/**
	 * How many players the server reported when the slot was held. Players it
	 * reports beyond that are taken to be the ones the slots were held for.
	 */
	playersAtHold?: number;
	/**
	 * Set while the server still has to load `entryId`. The player cannot
	 * join yet, and the hold starts over once the mission is up.
	 */
	preparingSince?: Date | null;
	serverId: string;
};

export type StoredQueueTicket = {
	/** The Steam ID, so a player holds one ticket at most. */
	_id: string;
	displayName: string;
	/**
	 * The missions the ticket waits for, best first. Empty or missing means
	 * any mission of its playlists.
	 */
	entryIds?: readonly string[] | null;
	/** MongoDB removes the ticket after this time. */
	expiresAt: Date;
	joinedAt: Date;
	match?: StoredQueueMatch | null;
	/** Tickets of one party share this and are seated on one server. */
	partyId?: string | null;
	/** The first playlist the ticket waits on. */
	playlistId: PlaylistId;
	/** Every playlist the ticket waits on. Missing means `playlistId` only. */
	playlistIds?: readonly PlaylistId[] | null;
	/** The last time the player's browser asked about the ticket. */
	seenAt: Date;
	userId: string;
};

/**
 * What the queue told a game server to run. The server asks for it with its
 * id, loads `entryId` while it is empty, and takes its following missions
 * from `wanted` for as long as the party plays on it.
 */
export type StoredServerOrder = {
	/** The id of the game server. */
	_id: string;
	createdAt: Date;
	entryId: string;
	/** MongoDB removes the order after this time. */
	expiresAt: Date;
	/** Set once the server runs `entryId`. */
	fulfilledAt?: Date | null;
	partyId?: string | null;
	playlistId: PlaylistId;
	/** The missions the seated party wants, best first. */
	wanted: readonly string[];
};

/** A slot on a live server. */
export type Seat = {
	connectAddress: string;
	/** The mission the server runs or is told to run, when known. */
	entryId: string | null;
	label: string;
	/**
	 * Set when the seat needs the server to load another mission first: the
	 * missions to order from it, the first one now.
	 */
	order: readonly string[] | null;
	/** How many players the server reported when the slot was given out. */
	players: number;
	/** True while the server still has to load `entryId`. */
	preparing: boolean;
	serverId: string;
};

type OpenServer = {
	connectAddress: string;
	entryId: string | null;
	freeSlots: number;
	/** Empty, promised to nobody and under no order: it can load any mission. */
	idle: boolean;
	label: string;
	/** Parties that hold slots on the server. */
	parties: Set<string>;
	players: number;
	serverId: string;
	/** True while the server loads the mission of an order. */
	switching: boolean;
};

/** What a plan knows beyond the tickets and the servers. */
export type PlanContext = {
	/**
	 * `serverId:entryId` pairs that failed to load lately. No party is sent
	 * there for that mission again for a while.
	 */
	blocked?: ReadonlySet<string>;
	/**
	 * The missions of the playlist's current window. Without them a ticket
	 * that names missions is seated like one that names none.
	 */
	entries?: readonly PlaylistEntry[];
	orders?: readonly StoredServerOrder[];
	/** Tickets that got a slot on another playlist in this pass. */
	skip?: ReadonlySet<string>;
};

export type QueueSnapshot = {
	/** Game servers that reported in the online window. */
	heartbeats: readonly StoredServerHeartbeat[];
	/** Tickets with a slot that is still held, on any playlist. */
	held: readonly StoredQueueTicket[];
	/** Tickets refreshed in the idle window, oldest first. */
	tickets: readonly StoredQueueTicket[];
};

export type PlaylistPlan = {
	/** Free slots on the live servers before `seats` are taken. */
	openSlots: number;
	/** The slot each waiting player gets now, by Steam ID. */
	seats: ReadonlyMap<string, Seat>;
	/** Live servers on the playlist, full ones included. */
	servers: number;
	/** Players still waiting after `seats`, oldest first. */
	unseated: readonly StoredQueueTicket[];
	/** Players waiting before `seats`, oldest first. */
	waiting: readonly StoredQueueTicket[];
};

/**
 * The playlist a live server counts toward. A server older than playlists
 * runs the default one for its mode, as the web portal assumes too.
 */
export function heartbeatPlaylistId(
	heartbeat: Pick<StoredServerHeartbeat, "mode" | "playlistId">
): PlaylistId {
	if (isPlaylistId(heartbeat.playlistId)) {
		return heartbeat.playlistId;
	}
	return heartbeat.mode === "expedition" ? "expeditions" : "missions";
}

/** True while the slot of a ticket is still held for its player. */
export function hasHeldSlot(
	ticket: Pick<StoredQueueTicket, "match">,
	now: number
): ticket is { match: StoredQueueMatch } {
	return (
		Boolean(ticket.match) && (ticket.match?.expiresAt.getTime() ?? 0) > now
	);
}

/** The playlists a ticket waits on. */
export function ticketPlaylists(
	ticket: Pick<StoredQueueTicket, "playlistId" | "playlistIds">
): readonly PlaylistId[] {
	return ticket.playlistIds && ticket.playlistIds.length > 0
		? ticket.playlistIds
		: [ticket.playlistId];
}

/**
 * The entry of the window a server runs, from its report. A server names
 * its mission by popfile. A report without a known mission counts for the
 * entry of its map when the window has only one there.
 */
export function serverEntry(
	heartbeat: Pick<StoredServerHeartbeat, "map" | "missionId">,
	entries: readonly PlaylistEntry[]
): PlaylistEntry | undefined {
	const mission = heartbeat.missionId.toLowerCase();
	const byMission = entries.filter(
		(entry) => entry.popfile && missionKey(entry.popfile) === mission
	);
	if (byMission.length === 1) {
		return byMission[0];
	}
	const pool = byMission.length > 0 ? byMission : entries;
	const onMap = pool.filter((entry) => entry.mapId === heartbeat.map);
	return onMap.length === 1 ? onMap[0] : byMission[0];
}

/** Waiting tickets as the groups that are seated together, oldest first. */
export function groupTickets(
	tickets: readonly StoredQueueTicket[]
): StoredQueueTicket[][] {
	const groups = new Map<string, StoredQueueTicket[]>();
	for (const ticket of tickets) {
		const key = ticket.partyId ? `party:${ticket.partyId}` : ticket._id;
		const group = groups.get(key);
		if (group) {
			group.push(ticket);
		} else {
			groups.set(key, [ticket]);
		}
	}
	return [...groups.values()];
}

/**
 * Who waits on a playlist and who can be seated now. Slots go to the oldest
 * tickets first and fill the busiest server first, so players land together.
 * A held slot counts as taken until its player joins or the hold ends, so a
 * server is never promised to more players than it has room for.
 *
 * The tickets of a party are seated on one server or not at all. A party
 * that does not fit yet does not hold up the players behind it.
 *
 * A ticket that names missions gets a server that runs one of them, or an
 * empty server nobody was promised, which is then told to load the first
 * mission the ticket can have there. That seat is `preparing` until the
 * server reports the mission.
 *
 * A server reports how many players it has, not who they are. So a player
 * counts as joined when the server reports more players than it had when the
 * oldest of its held slots was given out.
 *
 * Nobody is seated on a server whose last report is old: it may be gone.
 */
export function planPlaylist(
	playlistId: PlaylistId,
	snapshot: QueueSnapshot,
	now: number,
	context: PlanContext = {}
): PlaylistPlan {
	const entries = context.entries ?? [];
	const holds = new Map<
		string,
		{ count: number; parties: Set<string>; playersBefore: number }
	>();
	for (const ticket of snapshot.held) {
		if (hasHeldSlot(ticket, now)) {
			const { playersAtHold, serverId } = ticket.match;
			const hold = holds.get(serverId) ?? {
				count: 0,
				parties: new Set<string>(),
				playersBefore: Number.POSITIVE_INFINITY,
			};
			hold.count += 1;
			if (ticket.partyId) {
				hold.parties.add(ticket.partyId);
			}
			// A hold without a count is from an older version: nobody is
			// taken to have joined for it.
			hold.playersBefore = Math.min(
				hold.playersBefore,
				playersAtHold ?? Number.POSITIVE_INFINITY
			);
			holds.set(serverId, hold);
		}
	}
	const orders = new Map(
		(context.orders ?? [])
			.filter(
				(order) =>
					order.playlistId === playlistId && order.expiresAt.getTime() > now
			)
			.map((order) => [order._id, order])
	);

	const live = snapshot.heartbeats.filter(
		(heartbeat) => heartbeatPlaylistId(heartbeat) === playlistId
	);
	const open: OpenServer[] = [];
	for (const heartbeat of live) {
		const players = Math.max(0, Math.trunc(heartbeat.players));
		const hold = holds.get(heartbeat.serverId);
		const joined = hold ? Math.max(0, players - hold.playersBefore) : 0;
		const stillHeld = hold ? Math.max(0, hold.count - joined) : 0;
		const freeSlots = Math.trunc(heartbeat.maxPlayers) - players - stillHeld;
		const fresh = now - heartbeat.syncedAt.getTime() <= SEAT_FRESH_MS;
		if (heartbeat.connectAddress && fresh && freeSlots > 0) {
			const order = orders.get(heartbeat.serverId);
			const switching = Boolean(order && !order.fulfilledAt);
			// The order is the better word while the server loads its
			// mission, and until the server's next report names it.
			const ordered =
				order &&
				(switching ||
					(order.fulfilledAt?.getTime() ?? 0) > heartbeat.syncedAt.getTime());
			open.push({
				connectAddress: heartbeat.connectAddress,
				entryId: ordered
					? order.entryId
					: (serverEntry(heartbeat, entries)?.id ?? null),
				freeSlots,
				idle: players === 0 && !hold && !order,
				label: heartbeat.label,
				parties: hold?.parties ?? new Set<string>(),
				players,
				serverId: heartbeat.serverId,
				switching,
			});
		}
	}
	open.sort(
		(a, b) => b.players - a.players || a.serverId.localeCompare(b.serverId)
	);
	const openSlots = open.reduce((total, server) => total + server.freeSlots, 0);

	// A ticket whose hold ended is on its way out, not back in the queue.
	const waiting = snapshot.tickets.filter(
		(ticket) =>
			ticketPlaylists(ticket).includes(playlistId) &&
			!ticket.match &&
			!context.skip?.has(ticket._id)
	);
	const seats = new Map<string, Seat>();
	const unseated: StoredQueueTicket[] = [];
	for (const group of groupTickets(waiting)) {
		const first = group[0];
		if (!first) {
			continue;
		}
		const best = pickServer(open, group.length, first, entries, context);
		if (!best) {
			unseated.push(...group);
			continue;
		}
		const { order, server } = best;
		server.freeSlots -= group.length;
		server.idle = false;
		if (first.partyId) {
			server.parties.add(first.partyId);
		}
		if (order?.[0]) {
			server.entryId = order[0];
			server.switching = true;
		}
		for (const ticket of group) {
			seats.set(ticket._id, {
				connectAddress: server.connectAddress,
				entryId: server.entryId,
				label: server.label,
				order,
				players: server.players,
				preparing: server.switching,
				serverId: server.serverId,
			});
		}
	}
	return { openSlots, seats, servers: live.length, unseated, waiting };
}

/**
 * The server a group of `size` tickets is seated on, and the missions to
 * order from it when it has to load one first. In order of preference: the
 * server the party already holds slots on, a server that runs a wanted
 * mission, a server that is loading one, an idle server.
 */
function pickServer(
	open: readonly OpenServer[],
	size: number,
	first: StoredQueueTicket,
	entries: readonly PlaylistEntry[],
	context: PlanContext
):
	| { order: readonly string[] | null; rank: number; server: OpenServer }
	| undefined {
	// The missions the group can have on this playlist, best first. A group
	// whose missions all left the window takes any mission.
	const named = (first.entryIds ?? []).filter((id) =>
		entries.some((entry) => entry.id === id)
	);
	const wanted = named.length > 0 ? named : null;
	let best:
		| { order: readonly string[] | null; rank: number; server: OpenServer }
		| undefined;
	for (const server of open) {
		if (server.freeSlots < size) {
			continue;
		}
		let rank: number;
		let order: readonly string[] | null = null;
		if (
			!wanted ||
			(server.entryId !== null && wanted.includes(server.entryId))
		) {
			rank = server.switching ? 2 : 1;
		} else if (server.idle) {
			const loadable = wanted.filter(
				(id) => !context.blocked?.has(`${server.serverId}:${id}`)
			);
			if (loadable.length === 0) {
				continue;
			}
			rank = 3;
			order = loadable;
		} else {
			continue;
		}
		// A party that already holds slots on a server stays together.
		if (first.partyId && server.parties.has(first.partyId)) {
			rank = 0;
		}
		if (!best || rank < best.rank) {
			best = { order, rank, server };
		}
	}
	return best;
}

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
		queued: seated ? plan.unseated.length : plan.waiting.length,
		servers: plan.servers,
	};
}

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
					label: seat.label,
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
					: Math.max(
							5,
							PREPARE_ETA_SECONDS - Math.round((now - since) / 1000)
						),
			match: {
				connectAddress: since === undefined ? match.connectAddress : null,
				entryId: match.entryId ?? null,
				expiresAt: match.expiresAt.toISOString(),
				label: match.label,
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
