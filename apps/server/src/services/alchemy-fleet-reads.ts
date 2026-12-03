import type { GameServer, ServerStatus } from "@amajorai/gamecloud";
import type { PlaylistId } from "@renown/game-data";

import { isFresh } from "../lib/fresh";
import type { AlchemyClient } from "./alchemy-fleet-reports";
import {
	COMING_UP,
	isGone,
	type Pool,
	type PoolRead,
	READ_TTL_FAILED_MS,
	READ_TTL_MOVING_MS,
	READ_TTL_MS,
	reasonOf,
} from "./alchemy-fleet-rules";

/**
 * Reads the servers of each pool from Alchemy, at most once per time window,
 * and keeps the last status it saw of each server. A server that cannot be
 * read is left out of the pool and keeps its last known status.
 */
export class PoolReads {
	readonly #client: AlchemyClient;
	readonly #last = new Map<string, ServerStatus>();
	/** Whether the fleet waits on this server to come up. */
	readonly #moving: (id: string) => boolean;
	readonly #reads = new Map<PlaylistId, PoolRead>();

	constructor(client: AlchemyClient, moving: (id: string) => boolean) {
		this.#client = client;
		this.#moving = moving;
	}

	/** The next read of this pool goes to Alchemy, as after a wake. */
	forget(playlistId: PlaylistId): void {
		this.#reads.delete(playlistId);
	}

	/** The status Alchemy last gave for a server, if it ever answered. */
	lastStatus(id: string): ServerStatus | undefined {
		return this.#last.get(id);
	}

	/**
	 * The servers of a pool, read at most once per time window. The read
	 * fails only when none can be read.
	 */
	read(
		playlistId: PlaylistId,
		ids: readonly string[],
		now: number
	): Promise<Pool> {
		const cached = this.#reads.get(playlistId);
		if (cached && isFresh(cached.at, now, cached.ttlMs)) {
			return cached.pool;
		}
		const read: PoolRead = {
			at: now,
			pool: Promise.allSettled(
				ids.map((id) => this.#client.servers.get(id))
			).then((results) => {
				const servers: GameServer[] = [];
				const failed: { gone: boolean; id: string; reason: string }[] = [];
				for (const [index, result] of results.entries()) {
					if (result.status === "fulfilled") {
						servers.push(result.value);
						this.#last.set(result.value.id, result.value.status);
					} else {
						failed.push({
							gone: isGone(result.reason),
							id: ids[index] ?? "",
							reason: reasonOf(result.reason),
						});
					}
				}
				const [first] = results;
				if (servers.length === 0 && first?.status === "rejected") {
					throw first.reason;
				}
				return { failed, servers };
			}),
			ttlMs: READ_TTL_MOVING_MS,
		};
		read.pool.then(
			({ servers }) => {
				const moving = servers.some(
					(server) =>
						COMING_UP.has(server.status) ||
						server.status === "hibernating" ||
						this.#moving(server.id)
				);
				read.ttlMs = moving ? READ_TTL_MOVING_MS : READ_TTL_MS;
			},
			() => {
				read.ttlMs = READ_TTL_FAILED_MS;
			}
		);
		this.#reads.set(playlistId, read);
		return read.pool;
	}
}
