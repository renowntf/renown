import {
	bestWithinLimits,
	locationRegion,
	type PingLimitMember,
	serverPassesLimits,
	worstPing,
} from "@renown/game-data";
import type { OpenServer, StoredQueueTicket } from "./matchmaking-model";

// Ping in matchmaking, as pure functions. Each browser reports the player's
// ping to every region; a server's region comes from the location in its
// heartbeat. Each player has their own ping limit (game-data
// matchmaking-settings.ts): a server suits a group (a party, or one player)
// only when every member with ping data pings its region within their own
// limit. Of servers that rank the same, the one the slowest member pings
// lowest wins. A group or server without ping data is seated as before pings.

type PingTicket = Pick<StoredQueueTicket, "pingLimit" | "pings">;

/**
 * The group's ping to a server: its worst member's ping to the server's
 * region. Null when the server does not say where it runs or nobody in the
 * group measured that region.
 */
export function groupServerPing(
	group: readonly Pick<StoredQueueTicket, "pings">[],
	server: Pick<OpenServer, "location">
): number | null {
	const region = locationRegion(server.location);
	return region
		? worstPing(
				group.map((ticket) => ticket.pings),
				region
			)
		: null;
}

/** True when every member pings the server's region within their own limit. */
export function groupPassesLimits(
	group: readonly PingTicket[],
	server: Pick<OpenServer, "location">
): boolean {
	return serverPassesLimits(group, locationRegion(server.location));
}

/**
 * The server to send a group to at once (a fleet wake, a drop-in server):
 * of `servers`, the first whose region fits every member's own ping limit
 * with the lowest worst member ping. Undefined when none fits. Without ping
 * data the first server, as before pings. Filter for room before calling.
 */
export function bestServerForGroup<S extends { location?: unknown }>(
	group: readonly PingLimitMember[],
	servers: readonly S[]
): S | undefined {
	return bestWithinLimits(group, servers, (server) =>
		locationRegion(server.location)
	)?.candidate;
}

/**
 * True when ping `a` beats ping `b` in a tie of ranks. An unknown ping beats
 * nothing and loses to nothing, so servers without data keep their order.
 */
export function lowerPing(a: number | null, b: number | null): boolean {
	return a !== null && b !== null && a < b;
}
