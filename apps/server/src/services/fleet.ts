import { GameCloud } from "@amajorai/gamecloud";
import { env } from "@renown/env/server";
import type {
	FleetState,
	FleetUsage,
	PingLimitMember,
	PlaylistId,
} from "@renown/game-data";
import {
	FLEET_CAP_DEFAULT,
	PLAYLIST_IDS,
	playlistById,
} from "@renown/game-data";
import { Clock, Context, Effect, Layer, Schema } from "effect";

import type { DatabaseError } from "../errors";
import { readFleetCap } from "../fleet-cap-store";
import { isFresh } from "../lib/fresh";
import { alertFailedStart } from "../start-failed-alert";
import {
	AlchemyFleet,
	type FleetAnswer,
	type LiveServer,
	parseFleetPools,
} from "./alchemy-fleet";
import { IdleSleeper } from "./alchemy-fleet-idle";
import type { FleetReport } from "./azure-fleet";
import { makeAzureProvider } from "./azure-provider";
import { Database } from "./database";

/** The provider of on-demand servers did not answer or refused. */
export class FleetError extends Schema.TaggedError<FleetError>()("FleetError", {
	cause: Schema.Defect(),
}) {}

export type FleetStatus = {
	/**
	 * Renown ids of servers that reported a moment ago but sleep by now, so
	 * the queue seats nobody on them.
	 */
	asleep?: readonly string[];
	/** Seconds until a starting server should be up; null when unknown. */
	etaSeconds: number | null;
	/**
	 * When the start failed that keeps the fleet off now. Whoever waits for
	 * nothing else leaves the queue (queue-give-up.ts).
	 */
	failedAt?: number;
	state: FleetState;
	/** True when this call asked the provider for a server, which costs money. */
	woke?: boolean;
};

type FleetProvider = {
	/**
	 * Asks for a server on the playlist. Calling it again while one starts
	 * changes nothing, so the queue may call it on every pass. `live` are
	 * the servers of the playlist that report to Renown right now. `members`
	 * are the players it is for: it starts in the region within all their
	 * ping limits that they ping best, and nowhere when none is. Nothing
	 * starts while `cap` servers or more run or start (fleet-cap.ts).
	 */
	start(
		playlistId: PlaylistId,
		live: readonly LiveServer[],
		members: readonly PingLimitMember[],
		cap: number
	): Effect.Effect<FleetStatus, DatabaseError | FleetError>;
	/** What the fleet is doing for the playlist. It starts nothing. */
	status(
		playlistId: PlaylistId,
		live: readonly LiveServer[],
		cap: number
	): Effect.Effect<FleetStatus, DatabaseError | FleetError>;
	/** The servers that run or start now, for the admin page. */
	usage(): Effect.Effect<FleetUsage, FleetError>;
	/**
	 * Notes a game server's heartbeat, and puts the server to sleep when it
	 * sat empty right before its next paid hour (alchemy-fleet-idle.ts). The
	 * answer is the name of the server put to sleep, or null. `stillEmpty` is
	 * a last look right before an Azure machine is released.
	 */
	idle(
		report: FleetReport,
		stillEmpty: Effect.Effect<boolean>
	): Effect.Effect<string | null, FleetError>;
};

const OFF: FleetStatus = { etaSeconds: null, state: "off" };
const BUSY: FleetStatus = { etaSeconds: null, state: "busy" };

/** A deployment without on-demand servers: players queue for live ones only. */
const offProvider: FleetProvider = {
	idle: () => Effect.succeed(null),
	start: () => Effect.succeed(OFF),
	status: () => Effect.succeed(OFF),
	usage: () =>
		Effect.succeed({
			active: 0,
			byPlaylist: [],
			pooled: 0,
			provider: "off",
			unknown: 0,
		}),
};

/** How long a simulated server takes to come up. */
const SIMULATED_BOOT_MS = 20_000;
/** A simulated server nobody asks about for this long is gone again. */
const SIMULATED_IDLE_MS = 300_000;
const SIMULATED_SLOTS = 6;

/**
 * Pretends to start servers, for local development and tests. A started
 * server "boots" for 20 seconds, then reports in like a real game server by
 * writing its own heartbeat. Its address is from a range reserved for
 * documentation, so nothing can connect to it.
 */
function makeSimulatedProvider(
	database: Context.Service.Shape<typeof Database>
): FleetProvider {
	const servers = new Map<
		PlaylistId,
		{ announcedAt: number | null; lastAskedAt: number; startedAt: number }
	>();

	/**
	 * Forgets servers nobody asked about for a while: they are gone. A clock
	 * that went back (a test, a host time fix) forgets them too, or a server
	 * last asked about "in the future" would stay booting until then.
	 */
	const sweep = (now: number) => {
		for (const [playlistId, server] of servers) {
			if (!isFresh(server.lastAskedAt, now, SIMULATED_IDLE_MS)) {
				servers.delete(playlistId);
			}
		}
	};

	const look = (playlistId: PlaylistId, start: boolean, cap: number) =>
		Effect.gen(function* () {
			const now = yield* Clock.currentTimeMillis;
			sweep(now);
			let server = servers.get(playlistId);
			let woke = false;
			if (!server) {
				// The same hard cap as on Alchemy, so it can be tried locally.
				if (servers.size >= cap) {
					return BUSY;
				}
				if (!start) {
					return { etaSeconds: null, state: "idle" } satisfies FleetStatus;
				}
				server = { announcedAt: null, lastAskedAt: now, startedAt: now };
				servers.set(playlistId, server);
				woke = true;
			}
			server.lastAskedAt = now;
			const remaining = server.startedAt + SIMULATED_BOOT_MS - now;
			if (remaining > 0) {
				return {
					etaSeconds: Math.ceil(remaining / 1000),
					state: "starting",
					woke,
				} satisfies FleetStatus;
			}

			const playlist = playlistById(playlistId);
			const index = PLAYLIST_IDS.indexOf(playlistId);
			yield* database.run((db) =>
				db.collection("renown_server_heartbeats").updateOne(
					{ serverId: `simulated-${playlistId}` },
					{
						$set: {
							connectAddress: `203.0.113.${10 + index}:27015`,
							label: `Simulated ${playlist.label}`,
							map: "mvm_mannworks",
							maxPlayers: SIMULATED_SLOTS,
							missionId: "",
							mode: playlist.mode,
							playlistId,
							playlists: playlistId,
							sequence: now,
							status: "live",
							syncedAt: new Date(now),
						},
						$setOnInsert: { firstSeenAt: new Date(now), players: 0 },
					},
					{ upsert: true }
				)
			);
			// The first pass after the boot only reports in. The queue seats
			// its players on the next pass, when it reads the heartbeat. A pass
			// asks twice, so the answer holds for a second.
			server.announcedAt ??= now;
			const state: FleetState =
				now - server.announcedAt < 1000 ? "starting" : "busy";
			return { etaSeconds: state === "starting" ? 0 : null, state };
		});

	return {
		idle: () => Effect.succeed(null),
		start: (playlistId, _live, _members, cap) => look(playlistId, true, cap),
		status: (playlistId, _live, cap) => look(playlistId, false, cap),
		usage: () =>
			Effect.map(Clock.currentTimeMillis, (now): FleetUsage => {
				sweep(now);
				return {
					active: servers.size,
					byPlaylist: PLAYLIST_IDS.map((playlistId) => ({
						active: servers.has(playlistId) ? 1 : 0,
						playlistId,
						pooled: 1,
					})),
					pooled: PLAYLIST_IDS.length,
					provider: "simulated",
					unknown: 0,
				};
			}),
	};
}

/** The simulated fleet is never used in production, whatever is configured. */
function simulatedFleetIsOn(): boolean {
	return (
		env.RENOWN_FLEET === "simulated" &&
		(env.NODE_ENV as string | undefined) !== "production"
	);
}

/** How long a read of the saved cap is used before it is read again. */
const CAP_READ_TTL_MS = 5000;

/** Alchemy answers in well under a second. A slow answer must not hold the queue. */
const ALCHEMY_TIMEOUT_MS = 5000;

/**
 * Wakes sleeping servers on Alchemy Game Cloud through its SDK. The fleet is
 * built on first use and again when its settings change. With a setting
 * missing it stays off and says so once.
 */
function makeAlchemyProvider(): () => FleetProvider {
	let built:
		| {
				fleet: AlchemyFleet | null;
				settings: string;
				sleeper: IdleSleeper | null;
		  }
		| undefined;
	let pending: string[] = [];

	const fleet = (): AlchemyFleet | null => {
		const apiKey = env.ALCHEMY_API_KEY;
		const servers = env.RENOWN_FLEET_SERVERS;
		const baseUrl = env.ALCHEMY_API_URL;
		const alwaysOn = env.RENOWN_EXPEDITION_ALWAYS_ON === "on";
		const settings = JSON.stringify([apiKey, servers, baseUrl, alwaysOn]);
		if (built?.settings === settings) {
			return built.fleet;
		}
		const { pools, problems } = parseFleetPools(servers);
		pending = [...problems];
		if (!apiKey || pools.size === 0) {
			pending.push(
				"RENOWN_FLEET is alchemy, but ALCHEMY_API_KEY or RENOWN_FLEET_SERVERS is not set. No server is started."
			);
			built = { fleet: null, settings, sleeper: null };
			return null;
		}
		try {
			// Failed calls are not retried here: the queue asks again on its
			// next pass anyway.
			const client = new GameCloud({
				apiKey,
				...(baseUrl ? { baseUrl } : {}),
				maxRetries: 0,
				timeoutMs: ALCHEMY_TIMEOUT_MS,
				userAgent: "renown-queue",
			});
			// Always-on Expedition servers never sleep (expeditions.ts).
			const awake = new Set(alwaysOn ? (pools.get("expeditions") ?? []) : []);
			built = {
				fleet: new AlchemyFleet(client, pools, awake),
				settings,
				sleeper: new IdleSleeper(client, pools, awake),
			};
		} catch (error) {
			// The SDK refuses some settings, such as an address without https.
			pending.push(
				`The Alchemy settings are not usable (${error instanceof Error ? error.name : "error"}). Check ALCHEMY_API_URL. No server is started.`
			);
			built = { fleet: null, settings, sleeper: null };
		}
		return built.fleet;
	};

	/** The fleet, after the warnings about its settings are logged. */
	const fleetLogged = Effect.gen(function* () {
		const alchemy = fleet();
		const warnings = pending;
		pending = [];
		for (const warning of warnings) {
			yield* Effect.logWarning(warning);
		}
		return alchemy;
	});

	const ask = (
		playlistId: PlaylistId,
		live: readonly LiveServer[],
		start: boolean,
		members: readonly PingLimitMember[],
		cap: number
	) =>
		Effect.gen(function* () {
			const alchemy = yield* fleetLogged;
			if (!alchemy) {
				return OFF;
			}
			const now = yield* Clock.currentTimeMillis;
			const answer: FleetAnswer = yield* Effect.tryPromise({
				catch: (cause) => new FleetError({ cause }),
				try: () =>
					start
						? alchemy.start(playlistId, now, live, members, cap)
						: alchemy.status(playlistId, now, live, cap),
			});
			for (const warning of answer.warnings) {
				yield* Effect.logWarning(warning);
			}
			return {
				...answer.status,
				...(answer.asleep.length > 0 ? { asleep: answer.asleep } : {}),
				...(answer.woke ? { woke: true } : {}),
			};
		});

	const provider: FleetProvider = {
		idle: (report) =>
			Effect.gen(function* () {
				yield* fleetLogged;
				const sleeper = built?.sleeper;
				if (!sleeper) {
					return null;
				}
				const now = yield* Clock.currentTimeMillis;
				return yield* Effect.tryPromise({
					catch: (cause) => new FleetError({ cause }),
					try: () => sleeper.report(report, now),
				});
			}),
		start: (playlistId, live, members, cap) =>
			ask(playlistId, live, true, members, cap),
		status: (playlistId, live, cap) => ask(playlistId, live, false, [], cap),
		usage: () =>
			Effect.gen(function* () {
				const alchemy = yield* fleetLogged;
				if (!alchemy) {
					return yield* offProvider.usage();
				}
				const now = yield* Clock.currentTimeMillis;
				const usage = yield* Effect.tryPromise({
					catch: (cause) => new FleetError({ cause }),
					try: () => alchemy.usage(now),
				});
				return { ...usage, provider: "alchemy" } satisfies FleetUsage;
			}),
	};
	return () => provider;
}

/**
 * Game servers started on demand, one playlist at a time. The queue asks for
 * a server when players wait and no live server has room. A started server
 * joins the pool the usual way: it sends heartbeats, and the queue seats
 * players on it from those.
 *
 * `RENOWN_FLEET` picks the provider. `off` (the default) starts nothing.
 * `simulated` is for development. `alchemy` wakes a sleeping server of the
 * playlist's pool on Alchemy Game Cloud (see `alchemy-fleet.ts`). `azure`
 * starts and releases one machine (see `azure-fleet.ts`).
 *
 * Every provider keeps under the hard cap Admin sets on the admin page
 * (fleet-cap-store.ts): no server starts while that many run or start.
 */
export class Fleet extends Context.Service<
	Fleet,
	{
		/** Tells the fleet of a cap Admin just saved, so it holds at once. */
		capChanged(maxActive: number): Effect.Effect<void>;
		/** Notes a game server's heartbeat; see FleetProvider.idle. */
		idle(
			report: FleetReport,
			stillEmpty: Effect.Effect<boolean>
		): Effect.Effect<string | null, FleetError>;
		start(
			playlistId: PlaylistId,
			live: readonly LiveServer[],
			members?: readonly PingLimitMember[]
		): Effect.Effect<FleetStatus, DatabaseError | FleetError>;
		status(
			playlistId: PlaylistId,
			live: readonly LiveServer[]
		): Effect.Effect<FleetStatus, DatabaseError | FleetError>;
		usage(): Effect.Effect<FleetUsage, FleetError>;
	}
>()("renown/server/Fleet") {
	static readonly layer = Layer.effect(
		Fleet,
		Effect.gen(function* () {
			const database = yield* Database;
			const simulated = makeSimulatedProvider(database);
			const alchemy = makeAlchemyProvider();
			const azure = makeAzureProvider(
				(cause) => new FleetError({ cause }),
				(failedAt) => alertFailedStart(database, failedAt)
			);
			const provider = () => {
				if (env.RENOWN_FLEET === "azure") {
					return azure;
				}
				if (env.RENOWN_FLEET === "alchemy") {
					return alchemy();
				}
				return simulatedFleetIsOn() ? simulated : offProvider;
			};
			let cap = { at: Number.NEGATIVE_INFINITY, maxActive: FLEET_CAP_DEFAULT };
			// The saved cap, read again every few seconds, and at once when the
			// clock went back. While it cannot be read the last one read holds,
			// or the default before any.
			const capNow = Effect.gen(function* () {
				const now = yield* Clock.currentTimeMillis;
				if (isFresh(cap.at, now, CAP_READ_TTL_MS)) {
					return cap.maxActive;
				}
				const read = yield* readFleetCap.pipe(
					Effect.provideService(Database, database),
					Effect.map((setting) => setting.maxActive),
					Effect.catchTag("DatabaseError", (error) =>
						Effect.as(
							Effect.logWarning(
								`The server cap could not be read; ${cap.maxActive} holds`,
								error.cause
							),
							cap.maxActive
						)
					)
				);
				cap = { at: now, maxActive: read };
				return read;
			});
			return Fleet.of({
				capChanged: (maxActive) =>
					Effect.map(Clock.currentTimeMillis, (now) => {
						cap = { at: now, maxActive };
					}),
				idle: (report, stillEmpty) => provider().idle(report, stillEmpty),
				start: (playlistId, live, members = []) =>
					Effect.flatMap(capNow, (limit) =>
						provider().start(playlistId, live, members, limit)
					),
				status: (playlistId, live) =>
					Effect.flatMap(capNow, (limit) =>
						provider().status(playlistId, live, limit)
					),
				usage: () => provider().usage(),
			});
		})
	);
}
