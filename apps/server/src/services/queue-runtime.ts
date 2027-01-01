import type { PingLimitMember, PlaylistId } from "@renown/game-data";
import { getPlaylistStates } from "@renown/game-data";
import { Clock, Effect } from "effect";

import type { StoredServerHeartbeat } from "../domain";
import {
	PARTY_WAIT_MS,
	type QueueSnapshot,
	type StoredQueueTicket,
	type StoredServerOrder,
	ticketsInLine,
} from "../matchmaking";
import { closeQueueReady, notifyQueueReady } from "../notification-producers";
import { clearArrivals } from "../party-arrivals";
import { markReady } from "../party-ready";
import { SERVER_ORDERS } from "../server-orders";
import { serversBannedFrom } from "../staff-ban-store";
import { ONLINE_WINDOW_MS, readRenownConfig } from "../store";
import { type LiveServer, UncertainWake } from "./alchemy-fleet";
import { Database } from "./database";
import type { Fleet, FleetStatus } from "./fleet";
import { makeQueueMemory } from "./queue-memory";
import { FLEET_LOG_EVERY_MS } from "./queue-model";

const TICKETS = "renown_queue_tickets";

type Db = Parameters<Parameters<Database["Service"]["run"]>[0]>[0];

function ticketCollection(db: Db) {
	return db.collection<StoredQueueTicket>(TICKETS);
}

function orderCollection(db: Db) {
	return db.collection<StoredServerOrder>(SERVER_ORDERS);
}

/** The seat a merc is told about when their match is ready. */
type ReadySeat = {
	entryId?: string | null;
	label: string;
	location?: string | null;
	pingUrl?: string | null;
	serverId: string;
};

/** The services, collections and memory that every part of the queue shares. */
export type QueueRuntime = ReturnType<typeof makeQueueRuntime>;

/**
 * Builds what the parts of the queue share: the ticket and order
 * collections, the in-memory limits, and the reads of a matchmaking pass.
 */
export function makeQueueRuntime(
	database: Database["Service"],
	fleet: Fleet["Service"]
) {
	const memory = makeQueueMemory();
	/** When expired holds were last judged (queue-conduct.ts). */
	const conductSweep = { at: Number.NEGATIVE_INFINITY };
	let fleetLoggedAt = Number.NEGATIVE_INFINITY;
	let indexed = false;

	const tickets = <A>(
		query: (collection: ReturnType<typeof ticketCollection>) => Promise<A>
	) => database.run((db) => query(ticketCollection(db)));

	const orders = <A>(
		query: (collection: ReturnType<typeof orderCollection>) => Promise<A>
	) => database.run((db) => query(orderCollection(db)));

	/** Tells a merc their match is ready (notification-producers.ts). */
	const tellReady = (
		steamId: string,
		seat: ReadySeat,
		expiresAt: Date,
		now: number
	) =>
		database
			.run((db) =>
				notifyQueueReady(
					db,
					{ ...seat, entryId: seat.entryId ?? null, expiresAt, steamId },
					new Date(now)
				)
			)
			.pipe(Effect.ignore);

	/** Closes the "match is ready" notices of mercs who left the queue. */
	const callOffReady = (steamIds: readonly string[], now: number) =>
		database
			.run((db) =>
				Promise.all(
					steamIds.map((steamId) => closeQueueReady(db, steamId, new Date(now)))
				)
			)
			.pipe(Effect.ignore);

	/**
	 * Forgets the arrivals of a party that left the queue or its match, or
	 * was matched again (party-arrivals.ts). `partyId` null: players alone,
	 * each in their party of one.
	 */
	const forgetArrivals = (
		partyId: string | null,
		steamIds: readonly string[]
	) => database.run((db) => clearArrivals(db, partyId, steamIds));

	/** A party got its match: its members ready up again for the next one. */
	const spendReady = (partyId: string, steamIds: readonly string[]) =>
		database.run((db) => markReady(db, partyId, steamIds, null));

	/**
	 * What one pass of the queue works with. `reports` are all game servers
	 * that report; `heartbeats` leaves out the private ones, which never take
	 * queued strangers. The fleet needs them all: a private server it does not
	 * hear from looks like one that still starts, and nothing else is woken.
	 */
	const readSnapshot = (now: number) =>
		Effect.flatMap(readStored(now), ({ reports, ...stored }) =>
			Effect.map(
				database.run((db) =>
					serversBannedFrom(
						db,
						stored.tickets.map((ticket) => ticket._id),
						new Date(now)
					)
				),
				(
					banned
				): QueueSnapshot & {
					orders: StoredServerOrder[];
					reports: readonly StoredServerHeartbeat[];
				} => ({
					...stored,
					banned,
					heartbeats: reports.filter((report) => report.private !== true),
					reports,
				})
			)
		);

	const readStored = (now: number) =>
		Effect.all(
			{
				held: tickets((collection) =>
					collection
						.find({ "match.expiresAt": { $gt: new Date(now) } })
						.limit(500)
						.toArray()
				),
				orders: orders((collection) =>
					collection.find({}).limit(200).toArray()
				),
				reports: database.run((db) =>
					db
						.collection<StoredServerHeartbeat>("renown_server_heartbeats")
						.find({ syncedAt: { $gte: new Date(now - ONLINE_WINDOW_MS) } })
						.limit(200)
						.toArray()
				),
				tickets: Effect.map(
					tickets((collection) =>
						collection
							.find({ seenAt: { $gte: new Date(now - PARTY_WAIT_MS) } })
							.sort({ joinedAt: 1 })
							.limit(500)
							.toArray()
					),
					(asked) => ticketsInLine(asked, now)
				),
			},
			{ concurrency: "unbounded" }
		);

	/**
	 * What the fleet does for a playlist. A provider that fails is
	 * reported as busy: the queue keeps working on live servers.
	 */
	const fleetFor = (
		playlistId: PlaylistId,
		live: readonly LiveServer[],
		start: boolean,
		members: readonly PingLimitMember[] = []
	) =>
		(start
			? fleet.start(playlistId, live, members)
			: fleet.status(playlistId, live)
		).pipe(
			Effect.catchTag("FleetError", (error) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					// A wake without a clear answer may be billed all the
					// same, so it counts as a start.
					const maybeWoke = start && error.cause instanceof UncertainWake;
					if (now - fleetLoggedAt >= FLEET_LOG_EVERY_MS) {
						fleetLoggedAt = now;
						yield* Effect.logWarning("The fleet did not answer", error.cause);
					}
					return (
						maybeWoke
							? { etaSeconds: null, state: "starting", woke: true }
							: { etaSeconds: null, state: "busy" }
					) as FleetStatus;
				})
			)
		);

	const playlistStates = (now: number) =>
		Effect.map(readRenownConfig, (config) =>
			getPlaylistStates(new Date(now), config)
		).pipe(Effect.provideService(Database, database));

	const ensureIndexes = Effect.gen(function* () {
		if (indexed) {
			return;
		}
		yield* tickets(async (collection) => {
			await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
			await collection.createIndex({ seenAt: 1 });
		});
		yield* orders((collection) =>
			collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
		);
		indexed = true;
	});

	return {
		...memory,
		callOffReady,
		conductSweep,
		database,
		ensureIndexes,
		fleetFor,
		forgetArrivals,
		orders,
		playlistStates,
		readSnapshot,
		spendReady,
		tellReady,
		tickets,
	};
}
