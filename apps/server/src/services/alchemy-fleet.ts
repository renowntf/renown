import { ApiError, type GameServer } from "@amajorai/gamecloud";
import type {
	FleetUsage,
	PingLimitMember,
	PlaylistId,
} from "@renown/game-data";

import { SEAT_FRESH_MS } from "../matchmaking";
import { CapGuard } from "./alchemy-fleet-cap";
import { PoolReads } from "./alchemy-fleet-reads";
import {
	type AlchemyClient,
	type FleetAnswer,
	type FleetPools,
	type LiveServer,
	reportsByServer,
	UncertainWake,
} from "./alchemy-fleet-reports";
import {
	BROKEN,
	COMING_UP,
	MAX_IDLE_MINUTES,
	NOT_SERVING,
	OFF,
	pickWake,
	secondsUntil,
	type Seen,
	SETTLE_MS,
	SILENT_BENCH_MAX_MS,
	SILENT_BENCH_MS,
	sleepsAgain,
	sooner,
	STARTUP_BUDGET_MS,
	type Wake,
	WAKE_BUDGET_MS,
	WAKE_GRACE_MS,
	WAKE_RETRY_MS,
} from "./alchemy-fleet-rules";
export {
	parseFleetPools,
	reportsByServer,
	reportsFrom,
	UncertainWake,
} from "./alchemy-fleet-reports";
export type {
	AlchemyClient,
	FleetAnswer,
	FleetPools,
	LiveServer,
} from "./alchemy-fleet-reports";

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
//   never woken;
// - no server is woken while the hard cap of servers running at once is
//   reached (Admin sets it; alchemy-fleet-cap.ts).

export class AlchemyFleet {
	/** Servers that came up and never reported, with the time they may be woken again. */
	readonly #benched = new Map<string, number>();
	/** The hard cap on servers running at once, across every pool. */
	readonly #cap: CapGuard;
	readonly #client: AlchemyClient;
	/** Playlists whose last wake failed, with the time the next one may be sent. */
	readonly #holdOff = new Map<PlaylistId, number>();
	/** Servers on their way up, with the time they were first seen so. */
	readonly #pending = new Map<string, number>();
	readonly #pools: FleetPools;
	readonly #reader: PoolReads;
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

	constructor(
		client: AlchemyClient,
		pools: FleetPools,
		/** Servers kept awake around the clock (RENOWN_EXPEDITION_ALWAYS_ON). */
		private readonly alwaysOn: ReadonlySet<string> = new Set()
	) {
		this.#client = client;
		this.#pools = pools;
		this.#reader = new PoolReads(
			client,
			(id) => this.#wakes.has(id) || this.#pending.has(id)
		);
		this.#cap = new CapGuard(pools, this.#reader, this.#wakes);
	}

	/**
	 * What the pool of a playlist is doing. It wakes nothing. `cap` is the
	 * most servers that may run at once across every pool.
	 */
	status(
		playlistId: PlaylistId,
		now: number,
		live: readonly LiveServer[],
		cap = Number.POSITIVE_INFINITY
	): Promise<FleetAnswer> {
		return this.#look(playlistId, now, live, false, [], cap);
	}

	/** The servers that run or start now, by pool, for the admin page. */
	usage(now: number): Promise<Omit<FleetUsage, "provider">> {
		return this.#cap.usage(now);
	}

	/**
	 * Wakes one sleeping server of the playlist, unless one is on its way up
	 * already. Calling it again while a server starts changes nothing. `live`
	 * are the servers of the playlist that report to Renown right now.
	 * `members` are the players it is for: only a server in a region within
	 * all their ping limits is woken (pickWake). Nothing is woken while `cap`
	 * servers or more run or start across every pool.
	 */
	start(
		playlistId: PlaylistId,
		now: number,
		live: readonly LiveServer[],
		members: readonly PingLimitMember[] = [],
		cap = Number.POSITIVE_INFINITY
	): Promise<FleetAnswer> {
		return this.#look(playlistId, now, live, true, members, cap);
	}

	async #look(
		playlistId: PlaylistId,
		now: number,
		live: readonly LiveServer[],
		start: boolean,
		members: readonly PingLimitMember[],
		cap: number
	): Promise<FleetAnswer> {
		const ids = this.#pools.get(playlistId);
		if (!ids || ids.length === 0) {
			return { asleep: [], status: OFF, warnings: [], woke: false };
		}
		const pool = await this.#reader.read(playlistId, ids, now);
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
		const wakes = start || ids.some((id) => this.alwaysOn.has(id));
		// Nothing is woken while the cap is reached (alchemy-fleet-cap.ts).
		const full =
			(canWake || goingDown) && (await this.#full(now, cap, warnings));
		if (!wakes) {
			const state = (canWake || goingDown) && !full ? "idle" : "busy";
			return {
				asleep,
				status: { etaSeconds: null, state },
				warnings,
				woke: false,
			};
		}
		const heldOff = (this.#holdOff.get(playlistId) ?? 0) > now;
		// No server in a region within everyone's ping limit: the queue
		// keeps searching.
		const next =
			full || heldOff || unsure ? undefined : pickWake(wakeable, members);
		if (
			next &&
			(await this.#wakeUnderCap(playlistId, next.id, now, cap, warnings))
		) {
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
			status: {
				etaSeconds: null,
				state: goingDown && !full ? "starting" : "busy",
			},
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
				sleepsAgain(server) || this.alwaysOn.has(id)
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
		const sleeps = sleepsAgain(server) || this.alwaysOn.has(server.id);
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
		this.#reader.forget(playlistId);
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

	/** Whether `cap` servers or more run or start now, across every pool. */
	async #full(now: number, cap: number, warnings: string[]): Promise<boolean> {
		const warning = await this.#cap.check(now, cap);
		this.#warnOnce(warnings, "fleet:cap", warning);
		return warning !== null;
	}

	/** Wakes a server unless the cap is reached. True when it was woken. */
	async #wakeUnderCap(
		playlistId: PlaylistId,
		id: string,
		now: number,
		cap: number,
		warnings: string[]
	): Promise<boolean> {
		const warning = await this.#cap.wakeUnder(now, cap, () =>
			this.#wake(playlistId, id, now)
		);
		this.#warnOnce(warnings, "fleet:cap", warning);
		return warning === null;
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
