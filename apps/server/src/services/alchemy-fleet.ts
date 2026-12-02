import {
	ApiError,
	type GameServer,
	type ServerStatus,
} from "@amajorai/gamecloud";
import type { PlaylistId } from "@renown/game-data";
import { isPlaylistId } from "@renown/game-data";

import { SEAT_FRESH_MS } from "../matchmaking";
import type { FleetStatus } from "./fleet";

// Game servers on Alchemy Game Cloud, woken when players queue. Each playlist
// has a fixed pool of servers that are set up once (TF2, the Renown plugin and
// its sync token) and then sleep. A sleeping server costs no machine time and
// keeps its files. This module only wakes servers: Alchemy puts a server back
// to sleep itself after it sat empty (`autoHibernate` on the server).
//
// Every wake costs money: Alchemy bills a woken server for a whole hour at
// least. So the rules lean toward waking too little:
// - one server at a time per playlist, and none while another comes up;
// - an awake server counts as coming up until its game reports to Renown;
// - while Alchemy does not answer for a server that may be coming up, no
//   other server is woken;
// - a server that never reports is left asleep for an hour, then two, then
//   four, up to a day;
// - a server that would not go back to sleep by itself within an hour is
//   never woken.

/** The part of the Alchemy SDK client the fleet uses. */
export type AlchemyClient = {
	servers: {
		get(id: string): Promise<GameServer>;
		wake(id: string): Promise<unknown>;
	};
};

export type FleetPools = ReadonlyMap<PlaylistId, readonly string[]>;

/** A game server that reports to Renown right now. */
export type LiveServer = {
	connectAddress: string | null;
	serverId: string;
	/** When the report came in. A report without it counts as current. */
	syncedAt?: Date;
};

/**
 * A wake that got no clear answer: Alchemy failed half way or did not answer.
 * The server may be coming up and billed all the same, so the queue counts it
 * against the start limits.
 */
export class UncertainWake extends Error {
	constructor(cause: unknown) {
		super("The wake got no clear answer", { cause });
		this.name = "UncertainWake";
	}
}

export type FleetAnswer = {
	/**
	 * Renown ids of servers that reported a moment ago but sleep by now. Their
	 * last report is stale: nobody can join them.
	 */
	asleep: readonly string[];
	status: FleetStatus;
	/** Things an operator should fix. Each one is reported once. */
	warnings: readonly string[];
	/** True when this call sent a wake to Alchemy. */
	woke: boolean;
};

/**
 * Reads `RENOWN_FLEET_SERVERS` (`missions=id,id;expeditions=id`: the Alchemy
 * server ids of each playlist). A server id counts for the first playlist that
 * names it: one server cannot run two playlists.
 */
export function parseFleetPools(raw: string | undefined): {
	pools: FleetPools;
	problems: readonly string[];
} {
	const pools = new Map<PlaylistId, string[]>();
	const problems: string[] = [];
	const taken = new Set<string>();
	for (const part of (raw ?? "").split(";")) {
		const [name = "", list = ""] = part.trim().split("=");
		if (!name) {
			continue;
		}
		if (!isPlaylistId(name)) {
			problems.push(`RENOWN_FLEET_SERVERS names an unknown playlist: ${name}`);
			continue;
		}
		const ids = pools.get(name) ?? [];
		for (const id of list.split(",").map((entry) => entry.trim())) {
			if (!id) {
				continue;
			}
			if (taken.has(id)) {
				problems.push(`RENOWN_FLEET_SERVERS lists server ${id} twice`);
				continue;
			}
			taken.add(id);
			ids.push(id);
		}
		if (ids.length > 0) {
			pools.set(name, ids);
		}
	}
	return { pools, problems };
}

function splitAddress(address: string): { host: string; port: string | null } {
	const text = address.trim().toLowerCase();
	if (text.startsWith("[")) {
		const end = text.indexOf("]");
		return {
			host: text.slice(1, end),
			port: text.slice(end + 2) || null,
		};
	}
	const colon = text.lastIndexOf(":");
	// More than one colon without brackets is a bare IPv6 address.
	if (colon > 0 && text.indexOf(":") === colon) {
		return { host: text.slice(0, colon), port: text.slice(colon + 1) || null };
	}
	return { host: text, port: null };
}

/** The Renown server id is the name or slug of the Alchemy server. */
function sameName(live: LiveServer, server: GameServer): boolean {
	const id = live.serverId.toLowerCase();
	return id === server.slug?.toLowerCase() || id === server.name?.toLowerCase();
}

/**
 * The address the game reports is the one Alchemy gave the server. Host and
 * port must both match: several game servers can share one machine.
 */
function sameAddress(live: LiveServer, server: GameServer): boolean {
	if (!(live.connectAddress && server.connectAddress)) {
		return false;
	}
	const theirs = splitAddress(live.connectAddress);
	const ours = splitAddress(server.connectAddress);
	if (!(theirs.port && theirs.port === ours.port)) {
		return false;
	}
	const hosts = new Set<string>();
	for (const host of [
		server.ipv4,
		server.ipv6,
		server.hostname,
		server.platformHostname,
		ours.host,
	]) {
		if (host) {
			hosts.add(host.toLowerCase());
		}
	}
	return hosts.has(theirs.host);
}

/**
 * Whether a report to Renown comes from an Alchemy server. The two are tied
 * by name (the Renown server id is the name or slug of the Alchemy server) or
 * by address (the address the game reports is the one Alchemy gave it).
 */
export function reportsFrom(live: LiveServer, server: GameServer): boolean {
	return sameName(live, server) || sameAddress(live, server);
}

/**
 * The reports of each server of a pool, by Alchemy server id. A report counts
 * for one server only, and a name outranks an address: a report named after
 * one server is never taken for another on the same machine.
 */
export function reportsByServer(
	live: readonly LiveServer[],
	servers: readonly GameServer[]
): ReadonlyMap<string, readonly LiveServer[]> {
	const reports = new Map<string, LiveServer[]>();
	for (const entry of live) {
		const owner =
			servers.find((server) => sameName(entry, server)) ??
			servers.find((server) => sameAddress(entry, server));
		if (owner) {
			reports.set(owner.id, [...(reports.get(owner.id) ?? []), entry]);
		}
	}
	return reports;
}

/** A server in one of these states is on its way up. */
const COMING_UP: ReadonlySet<ServerStatus> = new Set([
	"queued",
	"provisioning",
	"installing",
	"waking",
]);

/** A server in one of these states needs a person. It is left alone. */
const BROKEN: ReadonlySet<ServerStatus> = new Set([
	"pending_payment",
	"unreachable",
	"suspended",
	"deleting",
	"deleted",
	"error",
]);

/** In these states the game is not running, whatever it reported last. */
const NOT_SERVING: ReadonlySet<ServerStatus> = new Set([
	"hibernating",
	"hibernated",
	"waking",
]);

/** The usual time from a wake to the first report. Only for the estimate. */
const WAKE_BUDGET_MS = 150_000;
/**
 * The usual time from Alchemy reporting a woken server as active to the game
 * reporting to Renown: it still has to load a map. Only for the estimate.
 */
const SETTLE_MS = 90_000;
/**
 * A server on its way up gets this long, from the first time it is seen, to
 * report to Renown. Until then it counts as starting, so no second server is
 * woken for the same players.
 */
const STARTUP_BUDGET_MS = 600_000;
/**
 * A server that came up and never reported is not woken again for this long.
 * The time doubles with every silent start in a row, up to a day.
 */
const SILENT_BENCH_MS = 3_600_000;
const SILENT_BENCH_MAX_MS = 86_400_000;
/**
 * A server is woken only when it goes back to sleep by itself after at most
 * this many empty minutes.
 */
const MAX_IDLE_MINUTES = 60;
/** A wake Alchemy does not show yet is not sent again for this long. */
const WAKE_GRACE_MS = 30_000;
/** A server whose wake Alchemy refused is not asked again for this long. */
const WAKE_RETRY_MS = 60_000;

/** How long one read of a pool is reused. */
const READ_TTL_MS = 10_000;
/** While a server comes up the queue wants fresher answers. */
const READ_TTL_MOVING_MS = 4000;
/** A failed read is not repeated for this long, so the queue stays fast. */
const READ_TTL_FAILED_MS = 15_000;

type Pool = {
	/**
	 * Servers Alchemy did not answer for, with a short reason. `gone` says
	 * Alchemy answered clearly that the key has no such server.
	 */
	failed: readonly { gone: boolean; id: string; reason: string }[];
	servers: readonly GameServer[];
};

type PoolRead = {
	at: number;
	pool: Promise<Pool>;
	ttlMs: number;
};

type Wake = {
	/** When Alchemy first reported the server as active after the wake. */
	activeAt?: number;
	requestedAt: number;
};

type Seen =
	| { etaSeconds: number | null; is: "coming-up" }
	| { is: "asleep" | "broken" | "going-down" | "up" };

const OFF: FleetStatus = { etaSeconds: null, state: "off" };

function secondsUntil(time: number, now: number): number | null {
	return time > now ? Math.ceil((time - now) / 1000) : null;
}

/** The earlier of two estimates; an unknown one loses to a known one. */
function sooner(a: number | null, b: number | null): number | null {
	if (a === null) {
		return b;
	}
	return b === null ? a : Math.min(a, b);
}

/** Why a read failed, in a few words and without anything secret. */
function reasonOf(error: unknown): string {
	if (error instanceof ApiError) {
		return `${error.status} ${error.code}`;
	}
	return error instanceof Error ? error.name : "no answer";
}

/** Alchemy said clearly that this key has no such server. */
function isGone(error: unknown): boolean {
	return (
		error instanceof ApiError && (error.status === 403 || error.status === 404)
	);
}

/** Whether a server goes back to sleep by itself soon enough to be woken. */
function sleepsAgain(server: GameServer): boolean {
	const idle = server.autoHibernate;
	return idle?.enabled === true && idle.idleMinutes <= MAX_IDLE_MINUTES;
}

export class AlchemyFleet {
	/** Servers that came up and never reported, with the time they may be woken again. */
	readonly #benched = new Map<string, number>();
	readonly #client: AlchemyClient;
	/** Playlists whose last wake failed, with the time the next one may be sent. */
	readonly #holdOff = new Map<PlaylistId, number>();
	/** Servers on their way up, with the time they were first seen so. */
	readonly #pending = new Map<string, number>();
	readonly #pools: FleetPools;
	readonly #reads = new Map<PlaylistId, PoolRead>();
	/** Servers whose wake was refused, with the time they may be asked again. */
	readonly #refused = new Map<string, number>();
	/**
	 * Servers last read as asleep or as up with their game reporting. Such a
	 * server is not on its way up, so a failed read of it holds nothing back.
	 */
	readonly #settled = new Set<string>();
	/** Servers last read as up with their game reporting. */
	readonly #up = new Set<string>();
	/** How many times in a row a server came up and never reported. */
	readonly #silences = new Map<string, number>();
	readonly #wakes = new Map<string, Wake>();
	readonly #warned = new Set<string>();

	constructor(client: AlchemyClient, pools: FleetPools) {
		this.#client = client;
		this.#pools = pools;
	}

	/** What the pool of a playlist is doing. It wakes nothing. */
	status(
		playlistId: PlaylistId,
		now: number,
		live: readonly LiveServer[]
	): Promise<FleetAnswer> {
		return this.#look(playlistId, now, live, false);
	}

	/**
	 * Wakes one sleeping server of the playlist, unless one is on its way up
	 * already. Calling it again while a server starts changes nothing. `live`
	 * are the servers of the playlist that report to Renown right now.
	 */
	start(
		playlistId: PlaylistId,
		now: number,
		live: readonly LiveServer[]
	): Promise<FleetAnswer> {
		return this.#look(playlistId, now, live, true);
	}

	async #look(
		playlistId: PlaylistId,
		now: number,
		live: readonly LiveServer[],
		start: boolean
	): Promise<FleetAnswer> {
		const ids = this.#pools.get(playlistId);
		if (!ids || ids.length === 0) {
			return { asleep: [], status: OFF, warnings: [], woke: false };
		}
		const pool = await this.#read(playlistId, ids, now);
		const warnings: string[] = [];
		const unread = new Map(
			pool.failed.map((entry) => [entry.id, entry.reason])
		);
		for (const id of ids) {
			const reason = unread.get(id);
			this.#warnOnce(
				warnings,
				`${id}:unread`,
				reason === undefined
					? null
					: `Alchemy server ${id} cannot be read (${reason}) and is skipped. Check its id in RENOWN_FLEET_SERVERS and the scope of the API key.`
			);
		}

		const wakeable: GameServer[] = [];
		const asleep: string[] = [];
		let comingUp = false;
		let goingDown = false;
		let eta: number | null = null;
		// A server Alchemy did not answer for may be on its way up. Until that
		// is known, nothing else is woken for the same players.
		let unsure = false;
		for (const entry of pool.failed) {
			if (entry.gone || !this.#mayBeRising(entry.id, now)) {
				continue;
			}
			const wake = this.#wakes.get(entry.id);
			if (wake) {
				comingUp = true;
				eta = sooner(eta, secondsUntil(wake.requestedAt + WAKE_BUDGET_MS, now));
			} else {
				unsure = true;
			}
		}
		const reportsOf = reportsByServer(live, pool.servers);
		for (const server of pool.servers) {
			const reports = reportsOf.get(server.id) ?? [];
			// A report from before the server slept says nothing about the
			// game now. Nobody is seated on it, and it does not make the
			// server count as up: that would wake a second server for players
			// the first one is still loading for.
			const current = NOT_SERVING.has(server.status)
				? []
				: reports.filter((entry) => this.#isCurrent(server.id, entry, now));
			asleep.push(
				...reports
					.filter((entry) => !current.includes(entry))
					.map((entry) => entry.serverId)
			);
			const seen = this.#observe(server, now, warnings, current.length > 0);
			if (seen.is === "coming-up") {
				comingUp = true;
				eta = sooner(eta, seen.etaSeconds);
			} else if (seen.is === "asleep") {
				if (this.#mayWake(server, now, warnings)) {
					wakeable.push(server);
				}
			} else if (seen.is === "going-down") {
				goingDown = true;
			}
		}

		if (comingUp) {
			return {
				asleep,
				status: { etaSeconds: eta, state: "starting" },
				warnings,
				woke: false,
			};
		}
		const canWake = wakeable.length > 0 && !unsure;
		if (!start) {
			const state = canWake || goingDown ? "idle" : "busy";
			return {
				asleep,
				status: { etaSeconds: null, state },
				warnings,
				woke: false,
			};
		}
		const heldOff = (this.#holdOff.get(playlistId) ?? 0) > now;
		const next = heldOff || unsure ? undefined : wakeable[0];
		if (next) {
			await this.#wake(playlistId, next.id, now);
			return {
				asleep,
				status: {
					etaSeconds: Math.ceil(WAKE_BUDGET_MS / 1000),
					state: "starting",
				},
				warnings,
				woke: true,
			};
		}
		// A server on its way to sleep is woken on a later pass, once it sleeps.
		return {
			asleep,
			status: { etaSeconds: null, state: goingDown ? "starting" : "busy" },
			warnings,
			woke: false,
		};
	}

	/**
	 * Whether a report comes from the game as it runs now. After a wake only
	 * reports that came in later count. With no wake on record (as after a
	 * restart of the API), an old report counts only for a server last seen
	 * up with its game reporting.
	 */
	#isCurrent(id: string, report: LiveServer, now: number): boolean {
		if (!report.syncedAt) {
			return true;
		}
		const at = report.syncedAt.getTime();
		const wake = this.#wakes.get(id);
		if (wake) {
			return at >= wake.requestedAt;
		}
		return this.#up.has(id) || now - at <= SEAT_FRESH_MS;
	}

	/**
	 * Whether a server Alchemy did not answer for may be on its way up: a wake
	 * was sent, or it was coming up when last read, or it was never read (as
	 * after a restart of the API). That doubt lasts as long as a start may.
	 */
	#mayBeRising(id: string, now: number): boolean {
		if (
			this.#settled.has(id) &&
			!this.#wakes.has(id) &&
			!this.#pending.has(id)
		) {
			return false;
		}
		const since = this.#pending.get(id) ?? now;
		this.#pending.set(id, since);
		return now - since < STARTUP_BUDGET_MS;
	}

	/**
	 * Where one server of a pool stands. `reporting` says whether its game
	 * reports to Renown right now.
	 */
	#observe(
		server: GameServer,
		now: number,
		warnings: string[],
		reporting: boolean
	): Seen {
		const { id, status } = server;
		const wake = this.#wakes.get(id);
		this.#up.delete(id);
		if (status === "active") {
			this.#warnOnce(
				warnings,
				`${id}:awake-forever`,
				sleepsAgain(server)
					? null
					: `Alchemy server ${server.name} does not sleep within ${MAX_IDLE_MINUTES} minutes of being empty. Turn on auto-hibernate with at most ${MAX_IDLE_MINUTES} idle minutes, or it is billed around the clock.`
			);
		}

		// On its way up: Alchemy says so, or the server is awake and its game
		// has not reported yet, or a wake was sent that Alchemy does not show.
		let rising: { etaSeconds: number | null } | null = null;
		if (COMING_UP.has(status)) {
			rising = {
				etaSeconds: wake
					? secondsUntil(wake.requestedAt + WAKE_BUDGET_MS, now)
					: null,
			};
		} else if (status === "active" && !reporting) {
			if (wake) {
				wake.activeAt ??= now;
			}
			rising = {
				etaSeconds:
					wake?.activeAt === undefined
						? null
						: secondsUntil(wake.activeAt + SETTLE_MS, now),
			};
		} else if (
			status === "hibernated" &&
			wake &&
			now - wake.requestedAt < WAKE_GRACE_MS
		) {
			rising = {
				etaSeconds: secondsUntil(wake.requestedAt + WAKE_BUDGET_MS, now),
			};
		}
		if (rising) {
			this.#settled.delete(id);
			const since = this.#pending.get(id) ?? now;
			this.#pending.set(id, since);
			if (now - since < STARTUP_BUDGET_MS) {
				return { etaSeconds: rising.etaSeconds, is: "coming-up" };
			}
			// It had its time. Other servers may be woken, and this one is not
			// woken again soon: a server that never reports is billed for nothing.
			this.#wakes.delete(id);
			if (!this.#warned.has(`${id}:silent`)) {
				const silences = (this.#silences.get(id) ?? 0) + 1;
				this.#silences.set(id, silences);
				const bench = Math.min(
					SILENT_BENCH_MS * 2 ** (silences - 1),
					SILENT_BENCH_MAX_MS
				);
				this.#benched.set(id, since + STARTUP_BUDGET_MS + bench);
				this.#warnOnce(
					warnings,
					`${id}:silent`,
					`Alchemy server ${server.name} is ${status}, but no Renown server reports from it. It is not woken again for ${Math.round(bench / 3_600_000)} h. Check the plugin, its sync token and public address, RENOWN_SYNC_SERVER_IDS, that the Renown server id is the name of the Alchemy server, and that tf_allow_server_hibernation is 0.`
				);
			}
			return { is: "broken" };
		}

		this.#pending.delete(id);
		this.#warnOnce(warnings, `${id}:silent`, null);
		if (status === "active") {
			this.#wakes.delete(id);
			this.#benched.delete(id);
			this.#silences.delete(id);
			this.#settled.add(id);
			this.#up.add(id);
			return { is: "up" };
		}
		if (status === "hibernated") {
			this.#wakes.delete(id);
			this.#settled.add(id);
			return { is: "asleep" };
		}
		this.#settled.delete(id);
		if (status === "hibernating") {
			return { is: "going-down" };
		}
		if (BROKEN.has(status)) {
			this.#warnOnce(
				warnings,
				`${id}:${status}`,
				`Alchemy server ${server.name} is ${status} and cannot take players.`
			);
		}
		return { is: "broken" };
	}

	/** Whether a sleeping server may be woken now. */
	#mayWake(server: GameServer, now: number, warnings: string[]): boolean {
		const sleeps = sleepsAgain(server);
		this.#warnOnce(
			warnings,
			`${server.id}:never-sleeps`,
			sleeps
				? null
				: `Alchemy server ${server.name} is not woken: auto-hibernate is off or waits longer than ${MAX_IDLE_MINUTES} minutes, so it would be billed with nobody on it. Turn it on with at most ${MAX_IDLE_MINUTES} idle minutes.`
		);
		return (
			sleeps &&
			(this.#refused.get(server.id) ?? 0) <= now &&
			(this.#benched.get(server.id) ?? 0) <= now
		);
	}

	/**
	 * Wakes a sleeping server. A wake that fails throws, and no other server
	 * of the playlist is woken for a while: after a failure nobody knows
	 * whether this one is coming up. The pool is read again on the next pass.
	 */
	async #wake(playlistId: PlaylistId, id: string, now: number): Promise<void> {
		this.#reads.delete(playlistId);
		this.#settled.delete(id);
		try {
			await this.#client.servers.wake(id);
		} catch (error) {
			this.#holdOff.set(playlistId, now + WAKE_GRACE_MS);
			if (error instanceof ApiError && error.status < 500) {
				// A clear no. This server is asked again later.
				this.#refused.set(id, now + WAKE_RETRY_MS);
				throw error;
			}
			// No answer, or Alchemy failed half way. It may have started the
			// wake all the same, so it counts as sent.
			this.#wakes.set(id, { requestedAt: now });
			throw new UncertainWake(error);
		}
		this.#refused.delete(id);
		this.#wakes.set(id, { requestedAt: now });
	}

	/**
	 * The servers of a pool, read at most once per time window. A server that
	 * cannot be read is left out. The read fails only when none can be read.
	 */
	#read(
		playlistId: PlaylistId,
		ids: readonly string[],
		now: number
	): Promise<Pool> {
		const cached = this.#reads.get(playlistId);
		if (cached && now - cached.at < cached.ttlMs) {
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
						this.#wakes.has(server.id) ||
						this.#pending.has(server.id)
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

	#warnOnce(warnings: string[], key: string, message: string | null): void {
		if (message === null) {
			this.#warned.delete(key);
		} else if (!this.#warned.has(key)) {
			this.#warned.add(key);
			warnings.push(message);
		}
	}
}
