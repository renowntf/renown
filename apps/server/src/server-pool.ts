import {
	AOT_SERVER_TYPE,
	isPlaylistId,
	type ServerTypeId,
	serverRunsPlaylist,
	serverTypeById,
	WALK_IN_SERVER_TYPES,
} from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import { heartbeatPlaylistId } from "./matchmaking-crew";
import { SEAT_FRESH_MS, type StoredServerOrder } from "./matchmaking-model";

// The pool: every Renown game server can run every server type (game-data
// server-types.ts), and what each one runs follows demand. In order:
//   1. A server with players, a run, held slots or an order is never moved.
//   2. The queue moves an empty server to the playlist a party waits for
//      (matchmaking-plan.ts, server-orders.ts).
//   3. An empty server with no order is moved so that every walk-in type
//      (a drop-in playlist, AOT) has a server while servers are spare
//      (walkInMoves below). The game server hears it as `switchPlaylist`
//      when it asks the playlist route, every 15 seconds while empty.
// A server is never moved into a type that needs more player slots than it
// launched with, nor to AOT without the AOT build and map, nor to a playlist
// its plugin build does not know (Civilian, Defend the Fort). A server whose
// report is older than SEAT_FRESH_MS is left out. See
// docs/internal/lobby-and-queue.md, "One pool".

/** What a heartbeat runs, or null when it is off the pool. */
export function serverTypeOf(
	heartbeat: Pick<StoredServerHeartbeat, "playlistId" | "serverType">
): ServerTypeId | null {
	if (isPlaylistId(heartbeat.playlistId)) {
		return heartbeat.playlistId;
	}
	// A server on AOT that takes orders says so. An older plugin's AOT
	// server, with no playlist, stays out of the pool.
	return heartbeat.serverType === "aot" ? "aot" : null;
}

/**
 * Whether a run is under way on a server: the plugin says so and a merc is
 * on it. The plugin sets a run up as soon as a map loads, so an empty server
 * says it runs one all day. Mercs who drop out of a real run keep their
 * server through crew holds (`crewHeld`), not through this flag.
 */
export function runUnderway(
	heartbeat: Pick<StoredServerHeartbeat, "players" | "runInProgress">
): boolean {
	return heartbeat.runInProgress === true && Math.trunc(heartbeat.players) > 0;
}

/**
 * Whether a server is on a map that is not Mann vs. Machine (every MvM map
 * is mvm_*): an Attack on Teufort server off the pool, whose plugin may
 * still report the Missions mode. Unknown maps say nothing.
 */
export function onNonMvmMap(map: unknown): boolean {
	return (
		typeof map === "string" &&
		map !== "" &&
		map !== "unknown" &&
		!map.startsWith("mvm_")
	);
}

/**
 * What a live server runs, for the site (live counts): its pool type, else
 * AOT for a server in AOT mode or on a map that is not MvM, else the default
 * playlist of its mode. An AOT server is never counted as Missions, so the
 * site never sends a Missions player to 2fort, and the pool never takes it
 * for a missing AOT server.
 */
export function liveServerType(
	heartbeat: Pick<
		StoredServerHeartbeat,
		"mode" | "playlistId" | "serverType"
	> & {
		map?: unknown;
	}
): ServerTypeId {
	const type = serverTypeOf(heartbeat);
	if (type !== null) {
		return type;
	}
	return heartbeat.mode === "aot" || onNonMvmMap(heartbeat.map)
		? AOT_SERVER_TYPE
		: heartbeatPlaylistId(heartbeat);
}

/**
 * The type a server serves: the one an order moves it to while it
 * switches, else the one it reports.
 */
export function servingType(
	heartbeat: Pick<StoredServerHeartbeat, "playlistId" | "serverType">,
	order: Pick<StoredServerOrder, "fulfilledAt" | "playlistId"> | undefined
): ServerTypeId | null {
	const reported = serverTypeOf(heartbeat);
	if (reported === null) {
		return null;
	}
	return order && !order.fulfilledAt && order.playlistId !== reported
		? order.playlistId
		: reported;
}

/**
 * Whether a server can run a type: AOT only when it says it has the AOT
 * build and an AOT map (`aotReady`), one of the newest playlists only when
 * its plugin names it (`playlists`), and any type only with the player
 * slots it needs. A server that does not say its slots (an older plugin) is
 * taken to have them for a playlist, as before.
 */
export function canHold(
	heartbeat: Pick<StoredServerHeartbeat, "aotReady" | "playlists" | "slots">,
	type: ServerTypeId
): boolean {
	if (type === AOT_SERVER_TYPE && heartbeat.aotReady !== true) {
		return false;
	}
	if (!serverRunsPlaylist(type, heartbeat.playlists ?? undefined)) {
		return false;
	}
	const { slots } = heartbeat;
	if (typeof slots !== "number" || !Number.isFinite(slots)) {
		return true;
	}
	return Math.trunc(slots) >= serverTypeById(type).slots;
}

/** What the walk-in rule reads: the servers that reported lately. */
export interface PoolState {
	heartbeats: readonly StoredServerHeartbeat[];
	/** Servers with a slot held for a queued merc. */
	heldServers: ReadonlySet<string>;
	orders: readonly StoredServerOrder[];
}

interface PoolServer {
	free: boolean;
	heartbeat: StoredServerHeartbeat;
	type: ServerTypeId;
}

/** Is the server free to move: empty, no run, no crew, no order, no hold. */
export function isFree(
	heartbeat: StoredServerHeartbeat,
	promised: boolean,
	now: number
): boolean {
	const crewUntil = heartbeat.crewHeldUntil?.getTime() ?? 0;
	const crew = (heartbeat.crewHeld?.length ?? 0) > 0 && crewUntil > now;
	return (
		!(promised || crew || runUnderway(heartbeat)) &&
		Math.trunc(heartbeat.players) <= 0
	);
}

/** The servers in the pool that reported lately, with what they serve. */
function poolServers(
	state: PoolState,
	now: number,
	asking: WalkInAsker | undefined
): PoolServer[] {
	const liveOrders = new Map(
		state.orders
			.filter((order) => order.expiresAt.getTime() > now)
			.map((order) => [order._id, order])
	);
	return state.heartbeats.flatMap((heartbeat) => {
		const order = liveOrders.get(heartbeat.serverId);
		const fresh = now - heartbeat.syncedAt.getTime() <= SEAT_FRESH_MS;
		const type =
			asking?.serverId === heartbeat.serverId && !order
				? asking.type
				: servingType(heartbeat, order);
		if (!(heartbeat.connectAddress && fresh)) {
			return [];
		}
		if (type === null) {
			// Off the pool (an older plugin's AOT server): it never moves, but
			// it keeps its walk-in type covered, so no other server goes there.
			const covers = liveServerType(heartbeat);
			return WALK_IN_SERVER_TYPES.includes(covers)
				? [{ free: false, heartbeat, type: covers }]
				: [];
		}
		// An admin's sm_renown_mode holds it (#151): its ask says so before
		// its next heartbeat does.
		const adminHeld =
			heartbeat.adminHeld === true ||
			(asking?.serverId === heartbeat.serverId && asking.held === true);
		const promised =
			Boolean(order) ||
			adminHeld ||
			state.heldServers.has(heartbeat.serverId);
		return [{ free: isFree(heartbeat, promised, now), heartbeat, type }];
	});
}

/** The server that asks, what it runs now, and whether an admin holds it. */
export interface WalkInAsker {
	held?: boolean;
	serverId: string;
	type: ServerTypeId;
}

/**
 * Empty servers to move so every walk-in type has one, as a map of server
 * id to type. Only an empty server with no order, no held slot, no crew and
 * no admin's hold (#151) moves, never the last server of another walk-in type, and never into a
 * type it lacks the slots for. Of the candidates, one of the type with the
 * most servers goes first, then the lowest id, so every server that asks
 * works out the same moves. `asking` is the server that asks and what it
 * runs now: its own answer is newer than its last heartbeat.
 */
export function walkInMoves(
	state: PoolState,
	now: number,
	asking?: WalkInAsker
): Map<string, ServerTypeId> {
	const servers = poolServers(state, now, asking);
	const count = new Map<ServerTypeId, number>();
	const countOf = (type: ServerTypeId) => count.get(type) ?? 0;
	for (const server of servers) {
		count.set(server.type, countOf(server.type) + 1);
	}
	const moves = new Map<string, ServerTypeId>();
	for (const walkIn of WALK_IN_SERVER_TYPES) {
		if (countOf(walkIn) > 0) {
			continue;
		}
		const [chosen] = servers
			.filter(
				(server) =>
					server.free &&
					// Only a plugin that knows the pool (it sends its slots) is
					// moved unasked; an older one stays on what its cfg runs.
					typeof server.heartbeat.slots === "number" &&
					!moves.has(server.heartbeat.serverId) &&
					canHold(server.heartbeat, walkIn) &&
					(countOf(server.type) > 1 ||
						!WALK_IN_SERVER_TYPES.includes(server.type))
			)
			.sort(
				(a, b) =>
					countOf(b.type) - countOf(a.type) ||
					a.heartbeat.serverId.localeCompare(b.heartbeat.serverId)
			);
		if (chosen) {
			moves.set(chosen.heartbeat.serverId, walkIn);
			count.set(chosen.type, countOf(chosen.type) - 1);
			count.set(walkIn, 1);
		}
	}
	return moves;
}
