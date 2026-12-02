import { GameCloud } from "@amajorai/gamecloud";
import { env } from "@renown/env/server";
import type { FleetState, PlaylistId } from "@renown/game-data";
import { PLAYLIST_IDS, playlistById } from "@renown/game-data";
import { Clock, Context, Effect, Layer, Schema } from "effect";

import type { DatabaseError } from "../errors";
import {
	AlchemyFleet,
	type FleetAnswer,
	type LiveServer,
	parseFleetPools,
} from "./alchemy-fleet";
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
	state: FleetState;
	/** True when this call asked the provider for a server, which costs money. */
	woke?: boolean;
};

type FleetProvider = {
	/**
	 * Asks for a server on the playlist. Calling it again while one starts
	 * changes nothing, so the queue may call it on every pass. `live` are
	 * the servers of the playlist that report to Renown right now.
	 */
	start(
		playlistId: PlaylistId,
		live: readonly LiveServer[]
	): Effect.Effect<FleetStatus, DatabaseError | FleetError>;
	/** What the fleet is doing for the playlist. It starts nothing. */
	status(
		playlistId: PlaylistId,
		live: readonly LiveServer[]
	): Effect.Effect<FleetStatus, DatabaseError | FleetError>;
};

const OFF: FleetStatus = { etaSeconds: null, state: "off" };

/** A deployment without on-demand servers: players queue for live ones only. */
const offProvider: FleetProvider = {
	start: () => Effect.succeed(OFF),
	status: () => Effect.succeed(OFF),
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

	const look = (playlistId: PlaylistId, start: boolean) =>
		Effect.gen(function* () {
			const now = yield* Clock.currentTimeMillis;
			let server = servers.get(playlistId);
			if (server && now - server.lastAskedAt > SIMULATED_IDLE_MS) {
				servers.delete(playlistId);
				server = undefined;
			}
			let woke = false;
			if (!server) {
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
		start: (playlistId) => look(playlistId, true),
		status: (playlistId) => look(playlistId, false),
	};
}

/** The simulated fleet is never used in production, whatever is configured. */
function simulatedFleetIsOn(): boolean {
	return (
		env.RENOWN_FLEET === "simulated" &&
		(env.NODE_ENV as string | undefined) !== "production"
	);
}

/** Alchemy answers in well under a second. A slow answer must not hold the queue. */
const ALCHEMY_TIMEOUT_MS = 5000;

/**
 * Wakes sleeping servers on Alchemy Game Cloud through its SDK. The fleet is
 * built on first use and again when its settings change. With a setting
 * missing it stays off and says so once.
 */
function makeAlchemyProvider(): () => FleetProvider {
	let built: { fleet: AlchemyFleet | null; settings: string } | undefined;
	let pending: string[] = [];

	const fleet = (): AlchemyFleet | null => {
		const apiKey = env.ALCHEMY_API_KEY;
		const servers = env.RENOWN_FLEET_SERVERS;
		const baseUrl = env.ALCHEMY_API_URL;
		const settings = JSON.stringify([apiKey, servers, baseUrl]);
		if (built?.settings === settings) {
			return built.fleet;
		}
		const { pools, problems } = parseFleetPools(servers);
		pending = [...problems];
		if (!apiKey || pools.size === 0) {
			pending.push(
				"RENOWN_FLEET is alchemy, but ALCHEMY_API_KEY or RENOWN_FLEET_SERVERS is not set. No server is started."
			);
			built = { fleet: null, settings };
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
			built = { fleet: new AlchemyFleet(client, pools), settings };
		} catch (error) {
			// The SDK refuses some settings, such as an address without https.
			pending.push(
				`The Alchemy settings are not usable (${error instanceof Error ? error.name : "error"}). Check ALCHEMY_API_URL. No server is started.`
			);
			built = { fleet: null, settings };
		}
		return built.fleet;
	};

	const ask = (
		playlistId: PlaylistId,
		live: readonly LiveServer[],
		start: boolean
	) =>
		Effect.gen(function* () {
			const alchemy = fleet();
			const warnings = pending;
			pending = [];
			for (const warning of warnings) {
				yield* Effect.logWarning(warning);
			}
			if (!alchemy) {
				return OFF;
			}
			const now = yield* Clock.currentTimeMillis;
			const answer: FleetAnswer = yield* Effect.tryPromise({
				catch: (cause) => new FleetError({ cause }),
				try: () =>
					start
						? alchemy.start(playlistId, now, live)
						: alchemy.status(playlistId, now, live),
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
		start: (playlistId, live) => ask(playlistId, live, true),
		status: (playlistId, live) => ask(playlistId, live, false),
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
 * playlist's pool on Alchemy Game Cloud (see `alchemy-fleet.ts`).
 */
export class Fleet extends Context.Service<Fleet, FleetProvider>()(
	"renown/server/Fleet"
) {
	static readonly layer = Layer.effect(
		Fleet,
		Effect.gen(function* () {
			const simulated = makeSimulatedProvider(yield* Database);
			const alchemy = makeAlchemyProvider();
			const provider = () => {
				if (env.RENOWN_FLEET === "alchemy") {
					return alchemy();
				}
				return simulatedFleetIsOn() ? simulated : offProvider;
			};
			return Fleet.of({
				start: (playlistId, live) => provider().start(playlistId, live),
				status: (playlistId, live) => provider().status(playlistId, live),
			});
		})
	);
}
