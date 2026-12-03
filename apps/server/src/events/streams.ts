import { EVENT_STREAM_LIMITS } from "@renown/game-data";

// The open streams and their limits: one per browser tab (a new stream from
// the same tab closes the old one), `perUser` per signed-in merc or guest
// address, `total` in all. Over a limit, a stream is refused with 429.

export interface OpenStream {
	close(): void;
	/** The merc's user id, or `guest:<address>`. */
	owner: string;
	/** The owner and the tab id, when the tab sent one. */
	tab: string | null;
}

export const streamLimits = { ...EVENT_STREAM_LIMITS };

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
		openStreamCount(stream.owner) >= streamLimits.perUser
	) {
		return null;
	}
	open.add(stream);
	return () => {
		open.delete(stream);
	};
}
