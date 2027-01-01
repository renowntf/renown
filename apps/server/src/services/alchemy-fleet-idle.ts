import type { GameServer } from "@amajorai/gamecloud";
import type { PlaylistId } from "@renown/game-data";

import { PoolReads } from "./alchemy-fleet-reads";
import {
	type AlchemyClient,
	type FleetPools,
	type LiveServer,
	reportsByServer,
} from "./alchemy-fleet-reports";
import {
	HEARTBEAT_MS,
	NEW_RUN_GAP_MS,
	sleepsNow,
	WAKE_BUDGET_MS,
} from "./alchemy-fleet-rules";

// Puts an empty on-demand server to sleep at the right time. Alchemy puts a
// server to sleep by itself once it sat empty for its idle minutes (15 by
// default). But Alchemy bills every wake by the started hour, one at least,
// so an empty server costs nothing more until its paid hour ends. It stays
// up for the next party until then, and Renown puts it to sleep a few
// minutes before a new hour would start with nobody on it.
//
// Every heartbeat of a game server comes here. Only a server that sat empty
// for a few minutes, right before its next paid hour, is looked up on
// Alchemy, so a busy server costs no Alchemy call.

/** One heartbeat of a game server. */
export type IdleReport = LiveServer & {
	/**
	 * Nobody is on the server, it holds no slot for a crew, and the queue
	 * has nobody seated on it or on the way.
	 */
	empty: boolean;
	/** The heartbeat's number: one every 30 seconds from the game's start, and
	 * some in between, as when a merc joins. */
	sequence: number;
};

/** A server that is in no pool is not looked up again for this long. */
const STRANGER_MS = 600_000;
/** A sleep that was sent is not sent again for this long. */
const SLEEP_RETRY_MS = 120_000;

type Seen = {
	/** Since when the server has been empty; null while it is not. */
	emptySince: number | null;
	lastAt: number;
	/** About when its machine was woken: the start of its paid time. */
	upSince: number;
};

type Found =
	| { is: "found"; playlistId: PlaylistId; server: GameServer }
	| { is: "stranger" }
	| { is: "unsure" };

export class IdleSleeper {
	readonly #alwaysOn: ReadonlySet<string>;
	readonly #client: AlchemyClient;
	readonly #pools: FleetPools;
	readonly #reader: PoolReads;
	readonly #seen = new Map<string, Seen>();
	/** Alchemy servers put to sleep, with the time a sleep may be sent again. */
	readonly #sent = new Map<string, number>();
	/** Renown servers in no pool, with the time they may be looked up again. */
	readonly #strangers = new Map<string, number>();

	constructor(
		client: AlchemyClient,
		pools: FleetPools,
		/** Servers kept awake around the clock (RENOWN_EXPEDITION_ALWAYS_ON). */
		alwaysOn: ReadonlySet<string> = new Set()
	) {
		this.#alwaysOn = alwaysOn;
		this.#client = client;
		this.#pools = pools;
		this.#reader = new PoolReads(client, () => false);
	}

	/**
	 * Notes a heartbeat, and puts its server to sleep when it is time. The
	 * answer is the name of the Alchemy server put to sleep, or null.
	 */
	async report(report: IdleReport, now: number): Promise<string | null> {
		const seen = this.#note(report, now);
		if (
			seen.emptySince === null ||
			(this.#strangers.get(report.serverId) ?? 0) > now ||
			!sleepsNow({
				awakeSince: seen.upSince,
				emptySince: seen.emptySince,
				now,
			})
		) {
			return null;
		}
		const found = await this.#find(report, now);
		if (found.is === "stranger") {
			this.#strangers.set(report.serverId, now + STRANGER_MS);
		}
		if (found.is !== "found") {
			return null;
		}
		const { playlistId, server } = found;
		// A server that does not sleep by itself is kept awake on purpose.
		if (
			server.status !== "active" ||
			server.autoHibernate?.enabled !== true ||
			this.#alwaysOn.has(server.id) ||
			(this.#sent.get(server.id) ?? 0) > now
		) {
			return null;
		}
		this.#sent.set(server.id, now + SLEEP_RETRY_MS);
		this.#reader.forget(playlistId);
		await this.#client.servers.hibernate(server.id);
		this.#seen.delete(report.serverId);
		return server.name || server.id;
	}

	/** What is known of a server after this heartbeat. */
	#note(report: IdleReport, now: number): Seen {
		const last = this.#seen.get(report.serverId);
		// A gap in the heartbeats means the server slept in between.
		const known = last && now - last.lastAt < NEW_RUN_GAP_MS ? last : null;
		// Its first heartbeat here says about how long the game has run, and
		// its machine was woken a little before. That holds after a restart of
		// the API too, when nothing else is known. Set once: the heartbeats in
		// between would make it look older and older (#1157).
		const counted =
			now - Math.max(0, report.sequence) * HEARTBEAT_MS - WAKE_BUDGET_MS;
		const seen: Seen = {
			emptySince: report.empty ? (known?.emptySince ?? now) : null,
			lastAt: now,
			upSince: known?.upSince ?? counted,
		};
		this.#seen.set(report.serverId, seen);
		return seen;
	}

	/** The pool server a heartbeat comes from. */
	async #find(report: IdleReport, now: number): Promise<Found> {
		let unsure = false;
		for (const [playlistId, ids] of this.#pools) {
			try {
				const pool = await this.#reader.read(playlistId, ids, now);
				const [id] = reportsByServer([report], pool.servers).keys();
				const server = pool.servers.find((entry) => entry.id === id);
				if (server) {
					return { is: "found", playlistId, server };
				}
				unsure ||= pool.failed.length > 0;
			} catch {
				unsure = true;
			}
		}
		return unsure ? { is: "unsure" } : { is: "stranger" };
	}
}
