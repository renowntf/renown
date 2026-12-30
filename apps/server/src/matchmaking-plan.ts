import {
	type PlaylistEntry,
	type PlaylistId,
	serverTypeById,
} from "@renown/game-data";
import {
	type OpenServer,
	type PlanContext,
	type PlaylistPlan,
	type QueueSnapshot,
	type Seat,
	SEAT_FRESH_MS,
	type StoredQueueTicket,
} from "./matchmaking-model";
import {
	groupTickets,
	hasHeldSlot,
	heldCrew,
	playableEntry,
	ticketPlaylists,
} from "./matchmaking-crew";
import { isAwaited } from "./matchmaking-line";
import {
	groupPassesLimits,
	groupServerPing,
	lowerPing,
} from "./matchmaking-ping";
import { canHold, runUnderway, serverTypeOf, servingType } from "./server-pool";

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
 *
 * Nobody is seated on a server off the pool either (renown_playlist "", like
 * an older Attack on Teufort server on 2fort): it runs its own map and takes
 * no orders, so a merc who queued would land on the wrong map. A server on
 * AOT that takes orders (renown_playlist "aot") is in the pool: the queue
 * can take it over when it is empty (server-pool.ts).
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
		{
			count: number;
			parties: Set<string>;
			playersBefore: number;
			steamIds: Set<string>;
		}
	>();
	for (const ticket of snapshot.held) {
		if (hasHeldSlot(ticket, now)) {
			const { playersAtHold, serverId } = ticket.match;
			const hold = holds.get(serverId) ?? {
				count: 0,
				parties: new Set<string>(),
				playersBefore: Number.POSITIVE_INFINITY,
				steamIds: new Set<string>(),
			};
			hold.count += 1;
			hold.steamIds.add(ticket._id);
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
	const liveOrders = (context.orders ?? []).filter(
		(order) => order.expiresAt.getTime() > now
	);
	const orderOf = new Map(liveOrders.map((order) => [order._id, order]));
	const orders = new Map(
		liveOrders
			.filter((order) => order.playlistId === playlistId)
			.map((order) => [order._id, order])
	);

	// A server ordered over from another playlist counts on the playlist it
	// moves to while it switches, and no longer on its old one.
	const live = snapshot.heartbeats.filter(
		(heartbeat) =>
			servingType(heartbeat, orderOf.get(heartbeat.serverId)) === playlistId
	);
	const open: OpenServer[] = [];
	for (const heartbeat of live) {
		const players = Math.max(0, Math.trunc(heartbeat.players));
		const hold = holds.get(heartbeat.serverId);
		const joined = hold ? Math.max(0, players - hold.playersBefore) : 0;
		const stillHeld = hold ? Math.max(0, hold.count - joined) : 0;
		// A crew member who got a slot through the queue is counted by that
		// slot, not twice.
		const crew = new Set(
			heldCrew(heartbeat, now).filter((steamId) => !hold?.steamIds.has(steamId))
		);
		// A server still switching over reports the team of what it ran.
		const seats =
			serverTypeOf(heartbeat) === playlistId
				? seatCap(heartbeat.maxPlayers, context.teamSize)
				: borrowedSeats(heartbeat, playlistId, context.teamSize);
		const freeSlots = Math.max(0, seats - players - stillHeld - crew.size);
		const fresh = now - heartbeat.syncedAt.getTime() <= SEAT_FRESH_MS;
		if (heartbeat.connectAddress && fresh && (freeSlots > 0 || crew.size > 0)) {
			// Only servers in the pool get here (see `live`), and they take
			// orders to load a party's mission.
			const order = orders.get(heartbeat.serverId);
			const switching = Boolean(order && !order.fulfilledAt);
			// A run under way (short-handed.ts). A report from an older plugin
			// says nothing, and the server counts as between runs, as does an
			// empty one (runUnderway).
			const inProgress = runUnderway(heartbeat)
				? {
						wave: Math.max(1, Math.trunc(heartbeat.wave ?? 1)),
						waves: Math.max(0, Math.trunc(heartbeat.waves ?? 0)),
					}
				: null;
			// The order is the better word while the server loads its
			// mission, and until the server's next report names it.
			const ordered =
				order &&
				(switching ||
					(order.fulfilledAt?.getTime() ?? 0) > heartbeat.syncedAt.getTime());
			open.push({
				borrowed: false,
				connectAddress: heartbeat.connectAddress,
				crew,
				entryId: ordered
					? order.entryId
					: (playableEntry(heartbeat, entries)?.id ?? null),
				forming:
					inProgress === null &&
					(players > 0 || stillHeld > 0 || crew.size > 0),
				freeSlots,
				// While mercs load in after a map change the server reports
				// nobody, but it is not empty.
				idle: players === 0 && !hold && !order && crew.size === 0,
				inProgress,
				label: heartbeat.label,
				location: heartbeat.location ?? null,
				parties: hold?.parties ?? new Set<string>(),
				pingUrl: heartbeat.pingUrl ?? null,
				players,
				serverId: heartbeat.serverId,
				shortHanded: inProgress !== null && (heartbeat.openRedSlots ?? 0) > 0,
				switching,
				takesOrders: true,
			});
		}
	}
	// The servers form one pool: an empty server of another type, with no
	// order, no crew and nobody promised to it, can be taken over, when it
	// has the player slots this playlist needs (server-pool.ts).
	const spare = snapshot.heartbeats.filter(
		(heartbeat) =>
			serverTypeOf(heartbeat) !== null &&
			serverTypeOf(heartbeat) !== playlistId &&
			canHold(heartbeat, playlistId) &&
			!orderOf.has(heartbeat.serverId) &&
			!context.taken?.has(heartbeat.serverId) &&
			!holds.has(heartbeat.serverId) &&
			Math.trunc(heartbeat.players) <= 0 &&
			!runUnderway(heartbeat) &&
			heldCrew(heartbeat, now).length === 0 &&
			Boolean(heartbeat.connectAddress) &&
			now - heartbeat.syncedAt.getTime() <= SEAT_FRESH_MS &&
			borrowedSeats(heartbeat, playlistId, context.teamSize) > 0
	);
	for (const heartbeat of spare) {
		open.push({
			borrowed: true,
			connectAddress: heartbeat.connectAddress ?? "",
			crew: new Set<string>(),
			entryId: null,
			forming: false,
			freeSlots: borrowedSeats(heartbeat, playlistId, context.teamSize),
			idle: true,
			inProgress: null,
			label: heartbeat.label,
			location: heartbeat.location ?? null,
			parties: new Set<string>(),
			pingUrl: heartbeat.pingUrl ?? null,
			players: 0,
			serverId: heartbeat.serverId,
			shortHanded: false,
			switching: false,
			takesOrders: true,
		});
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
	const awaiting = new Set<string>();
	for (const group of groupTickets(waiting)) {
		const first = group[0];
		if (!first) {
			continue;
		}
		// The party waits for its quiet member with its place in line. It
		// holds no slots meanwhile, so the players behind it go on.
		if (group.some((ticket) => isAwaited(ticket, now))) {
			unseated.push(...group);
			for (const ticket of group) {
				awaiting.add(ticket._id);
			}
			continue;
		}
		const best = pickServer(open, group, first, entries, context);
		if (!best) {
			unseated.push(...group);
			continue;
		}
		const { order, server } = best;
		// Crew members take the slots held for them.
		const returning = group.filter((ticket) => server.crew.has(ticket._id));
		for (const ticket of returning) {
			server.crew.delete(ticket._id);
		}
		server.freeSlots -= group.length - returning.length;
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
				inProgress: server.inProgress,
				label: server.label,
				location: server.location,
				order,
				pingUrl: server.pingUrl,
				// Held crew slots count as players here: a crew member who
				// comes back is not taken for the player of this slot.
				players: server.players + server.crew.size,
				preparing: server.switching,
				serverId: server.serverId,
			});
		}
	}
	// A busy server of the pool frees up when its run ends: a player can
	// wait for it even while no server takes the playlist right now.
	const pool = new Set(live.map((heartbeat) => heartbeat.serverId));
	for (const heartbeat of snapshot.heartbeats) {
		if (
			serverTypeOf(heartbeat) !== null &&
			canHold(heartbeat, playlistId) &&
			Boolean(heartbeat.connectAddress) &&
			now - heartbeat.syncedAt.getTime() <= SEAT_FRESH_MS &&
			borrowedSeats(heartbeat, playlistId, context.teamSize) > 0
		) {
			pool.add(heartbeat.serverId);
		}
	}
	return {
		awaiting,
		openSlots,
		pool: pool.size,
		seats,
		servers: live.length + spare.length,
		unseated,
		waiting,
	};
}

/**
 * The seats a server taken over from another type has here. Its report
 * counts the team of what it runs now (6 on Gauntlet), so a server that
 * says how many slots it launched with gets the team of this playlist; an
 * older one keeps what it reports.
 */
function borrowedSeats(
	heartbeat: Parameters<typeof serverTypeOf>[0] & {
		maxPlayers: number;
		slots?: number | null;
	},
	playlistId: PlaylistId,
	teamSize: number | undefined
): number {
	const seats =
		typeof heartbeat.slots === "number"
			? (teamSize ?? serverTypeById(playlistId).seats)
			: heartbeat.maxPlayers;
	return seatCap(seats, teamSize);
}

/**
 * The seats a server has: what it reports, but never more than the team of
 * the window it runs (Big Squad), so a 6-merc window never seats a 7th merc
 * on a server that reports 10.
 */
export function seatCap(maxPlayers: number, teamSize?: number): number {
	const reported = Math.max(0, Math.trunc(maxPlayers));
	if (teamSize === undefined || !Number.isFinite(teamSize)) {
		return reported;
	}
	return Math.min(reported, Math.max(1, Math.trunc(teamSize)));
}

/**
 * The server a group of tickets is seated on, and the missions to order from
 * it when it has to load one first. In order of preference: the server that
 * holds slots for the group's mercs because they played its last run, the
 * server the party already holds slots on, a server mid-run that lost a
 * merc (short-handed.ts), a squad gathering before its run on a wanted
 * mission (backfill), a server that runs a wanted mission, a server that is
 * loading one, an idle server that follows a playlist, an empty server of
 * another playlist to take over. A group with a ticket that does not join
 * games in progress skips servers mid-run. A server whose region a merc of
 * the group pings above their own ping limit is skipped, and of servers that
 * rank the same the lower worst ping wins (matchmaking-ping.ts).
 */
function pickServer(
	open: readonly OpenServer[],
	group: readonly StoredQueueTicket[],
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
	const dropIn = context.dropIn === true;
	const wanted = named.length > 0 && !dropIn ? named : null;
	// A merc who turned off "join a game in progress" keeps the whole group
	// off servers mid-run.
	const freshRunsOnly =
		!dropIn && group.some((ticket) => ticket.joinInProgress === false);
	let best:
		| { order: readonly string[] | null; rank: number; server: OpenServer }
		| undefined;
	let bestPing: number | null = null;
	for (const server of open) {
		const returning = group.filter((ticket) =>
			server.crew.has(ticket._id)
		).length;
		if (server.freeSlots + returning < group.length) {
			continue;
		}
		if (freshRunsOnly && server.inProgress && returning === 0) {
			continue;
		}
		// Too far for a merc's own ping limit (matchmaking-ping.ts). Without
		// ping data every server passes.
		if (!groupPassesLimits(group, server)) {
			continue;
		}
		const ping = groupServerPing(group, server);
		// Back to the crew's server, whatever it runs: the group plays on
		// with the mercs it just played with.
		if (returning > 0) {
			if (!best || best.rank > -1) {
				best = { order: null, rank: -1, server };
				bestPing = ping;
			}
			continue;
		}
		let rank: number;
		let order: readonly string[] | null = null;
		if (server.borrowed) {
			// Taken over from another playlist: it always loads a mission of
			// this one first, the group's own or else the window's first. Only
			// when no server of the playlist itself will do.
			const missions =
				wanted ?? (entries[0] ? [entries[0].id] : ([] as string[]));
			const loadable = missions.filter(
				(id) => !context.blocked?.has(`${server.serverId}:${id}`)
			);
			if (loadable.length === 0) {
				continue;
			}
			rank = 3.5;
			order = loadable;
		} else if (
			!wanted ||
			(server.entryId !== null && wanted.includes(server.entryId))
		) {
			rank = server.switching ? 2 : 1;
			// The holes of a run that lost a merc are filled first, then a
			// squad that gathers before its run (backfill), so it starts full
			// instead of the queue opening a second, empty server.
			if (server.shortHanded && !dropIn) {
				rank = 0.5;
			} else if (server.forming && !server.switching && !dropIn) {
				rank = 0.75;
			}
		} else if (server.idle && server.takesOrders) {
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
		// A tie goes to the lower ping, then to the fuller server (the order
		// of `open`).
		if (
			!best ||
			rank < best.rank ||
			(rank === best.rank && lowerPing(ping, bestPing))
		) {
			best = { order, rank, server };
			bestPing = ping;
		}
	}
	return best;
}
