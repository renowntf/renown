import type { ServerStatus } from "@amajorai/gamecloud";
import type {
	FleetPlaylistUsage,
	FleetUsage,
	PlaylistId,
} from "@renown/game-data";

import type { PoolReads } from "./alchemy-fleet-reads";
import type { FleetPools } from "./alchemy-fleet-reports";
import { type Pool, WAKE_GRACE_MS, type Wake } from "./alchemy-fleet-rules";

// The hard cap on servers running at once (game-data fleet-cap.ts), on the
// Alchemy side: which pool servers count as running, and one wake decision at
// a time so two playlists cannot both take the last place under the cap.

/** In these states Alchemy bills no machine time for a server. */
const NOT_RUNNING: ReadonlySet<ServerStatus> = new Set([
	"hibernated",
	"deleted",
]);

export type Running = {
	byPlaylist: FleetPlaylistUsage[];
	/** Alchemy ids of the servers that run or start now. */
	ids: Set<string>;
	/** Servers counted as running because Alchemy did not answer for them. */
	unknown: number;
};

/**
 * The pool servers that run or start now. A server counts unless Alchemy
 * shows it asleep and no wake of it is under way. A server Alchemy did not
 * answer for counts unless it was last seen asleep with no wake sent since:
 * a failed read never lets more servers start.
 */
export function countRunning(input: {
	lastStatus: (id: string) => ServerStatus | undefined;
	now: number;
	pools: FleetPools;
	/** Each pool as read now; null when the whole read failed. */
	reads: ReadonlyMap<PlaylistId, Pool | null>;
	wakes: ReadonlyMap<string, Wake>;
}): Running {
	const { lastStatus, now, pools, reads, wakes } = input;
	const ids = new Set<string>();
	const byPlaylist: FleetPlaylistUsage[] = [];
	let unknown = 0;
	for (const [playlistId, poolIds] of pools) {
		const pool = reads.get(playlistId) ?? null;
		const seen = new Map(
			pool?.servers.map((server) => [server.id, server.status])
		);
		// Alchemy said clearly the key has no such server: nothing runs.
		const gone = new Set(
			pool?.failed.filter((entry) => entry.gone).map((entry) => entry.id)
		);
		let active = 0;
		for (const id of poolIds) {
			const wake = wakes.get(id);
			const status = seen.get(id);
			let running: boolean;
			if (gone.has(id)) {
				running = false;
			} else if (status === undefined) {
				const last = lastStatus(id);
				running =
					wake !== undefined || last === undefined || !NOT_RUNNING.has(last);
				if (running) {
					unknown += 1;
				}
			} else {
				running =
					!NOT_RUNNING.has(status) ||
					(wake !== undefined && now - wake.requestedAt < WAKE_GRACE_MS);
			}
			if (running) {
				ids.add(id);
				active += 1;
			}
		}
		byPlaylist.push({ active, playlistId, pooled: poolIds.length });
	}
	return { byPlaylist, ids, unknown };
}

/** Runs tasks one after another, so a count and the wake it allows stay together. */
export class WakeGate {
	#tail: Promise<unknown> = Promise.resolve();

	run<T>(task: () => Promise<T>): Promise<T> {
		const next = this.#tail.then(task);
		this.#tail = next.catch(() => undefined);
		return next;
	}
}

/**
 * Keeps the fleet under the cap. Its answers are a warning for the operator
 * when the cap is reached, and null when it is not.
 */
export class CapGuard {
	readonly #gate = new WakeGate();
	readonly #pools: FleetPools;
	readonly #reader: PoolReads;
	readonly #wakes: ReadonlyMap<string, Wake>;

	constructor(
		pools: FleetPools,
		reader: PoolReads,
		wakes: ReadonlyMap<string, Wake>
	) {
		this.#pools = pools;
		this.#reader = reader;
		this.#wakes = wakes;
	}

	/** The warning when `cap` servers or more run or start now; else null. */
	async check(now: number, cap: number): Promise<string | null> {
		if (!Number.isFinite(cap)) {
			return null;
		}
		const running = (await this.#running(now)).ids.size;
		return running >= cap ? capWarning(running, cap) : null;
	}

	/** The servers that run or start now, by pool, for the admin page. */
	async usage(now: number): Promise<Omit<FleetUsage, "provider">> {
		const running = await this.#running(now);
		let pooled = 0;
		for (const ids of this.#pools.values()) {
			pooled += ids.length;
		}
		return {
			active: running.ids.size,
			byPlaylist: running.byPlaylist,
			pooled,
			unknown: running.unknown,
		};
	}

	/**
	 * Runs `wake` unless the cap is reached, and answers as `check` does. One
	 * count and its wake run at a time, so two playlists never both take the
	 * last place under the cap.
	 */
	wakeUnder(
		now: number,
		cap: number,
		wake: () => Promise<void>
	): Promise<string | null> {
		return this.#gate.run(async () => {
			const warning = await this.check(now, cap);
			if (warning === null) {
				await wake();
			}
			return warning;
		});
	}

	/** The servers of every pool that run or start now. */
	async #running(now: number): Promise<Running> {
		const reads = new Map<PlaylistId, Pool | null>();
		await Promise.all(
			[...this.#pools].map(async ([playlistId, ids]) => {
				reads.set(
					playlistId,
					await this.#reader.read(playlistId, ids, now).catch(() => null)
				);
			})
		);
		return countRunning({
			lastStatus: (id) => this.#reader.lastStatus(id),
			now,
			pools: this.#pools,
			reads,
			wakes: this.#wakes,
		});
	}
}

/** The warning when the cap stops a start. */
export function capWarning(running: number, cap: number): string {
	return cap === 0
		? "The server cap is 0, so no server is started. Raise it on the admin page to start servers again."
		: `The server cap is reached: ${running} of ${cap} servers run or start, so no more are started until some go back to sleep. Raise it on the admin page if more are needed.`;
}
