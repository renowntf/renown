import { EVENT_HEARTBEAT_MS, EVENT_STREAM_LIMITS } from "@renown/game-data";

// The open streams and their limits: one per browser tab (a new stream from
// the same tab closes the old one), `perUser` per signed-in merc or guest
// address, `perAddress` per network address whoever is signed in there, and
// `total` in all. Over a limit, a stream is refused with 429.

export interface OpenStream {
	/** The network address it came from, as the edge proxy reports it. */
	address: string;
	close(): void;
	/** The merc's user id, or `guest:<address>`. */
	owner: string;
	/** The signed-in merc's Steam ID, when there is one. */
	steamId?: string;
	/** The owner and the tab id, when the tab sent one. */
	tab: string | null;
	/** The topics it follows, as the bus names them. */
	topics: readonly string[];
}

export const streamLimits: Record<keyof typeof EVENT_STREAM_LIMITS, number> = {
	...EVENT_STREAM_LIMITS,
};
/** How often a quiet stream gets its comment line, and how often a signed-in
 * one looks whether its sign-in still stands (tests shorten them). */
export const streamTuning = {
	heartbeatMs: EVENT_HEARTBEAT_MS,
	signInMs: 60_000,
};

const open = new Set<OpenStream>();

/** Counts of open streams, for tests and the admin. */
export function openStreamCount(owner?: string): number {
	if (owner === undefined) {
		return open.size;
	}
	let count = 0;
	for (const stream of open) {
		count += stream.owner === owner ? 1 : 0;
	}
	return count;
}

function addressCount(address: string): number {
	let count = 0;
	for (const stream of open) {
		count += stream.address === address ? 1 : 0;
	}
	return count;
}

/**
 * Adds a stream, first closing the older stream of the same tab. Returns a
 * release function, or null when a limit is reached.
 */
export function admitStream(stream: OpenStream): (() => void) | null {
	if (stream.tab) {
		for (const other of [...open]) {
			if (other.tab === stream.tab) {
				open.delete(other);
				other.close();
			}
		}
	}
	if (
		open.size >= streamLimits.total ||
		openStreamCount(stream.owner) >= streamLimits.perUser ||
		addressCount(stream.address) >= streamLimits.perAddress
	) {
		return null;
	}
	open.add(stream);
	return () => {
		open.delete(stream);
	};
}

/**
 * A live stream ends with the membership: closes the streams on a members'
 * topic whose merc is not one of `members`. The tab connects again by itself
 * and goes on with the topics it may still follow (events/access.ts).
 */
export function closeForOthers(
	topic: string,
	members: readonly string[]
): void {
	for (const stream of [...open]) {
		if (
			stream.topics.includes(topic) &&
			!(stream.steamId && members.includes(stream.steamId))
		) {
			open.delete(stream);
			stream.close();
		}
	}
}

/** Closes every open stream: the API is stopping. */
export function closeAllStreams(): void {
	for (const stream of [...open]) {
		open.delete(stream);
		stream.close();
	}
}
