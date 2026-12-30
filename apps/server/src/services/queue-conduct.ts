import { DECLINE_GRACE_MS, type QueueConduct } from "@renown/game-data";
import { Effect } from "effect";

import {
	conductQueueRefusal,
	mercsOnServer,
	readConduct,
	recordOffence,
} from "../conduct-store";
import type { StoredServerHeartbeat } from "../domain";
import { ApiError } from "../errors";
import {
	hasHeldSlot,
	MATCH_HOLD_MS,
	SEAT_FRESH_MS,
	type StoredQueueMatch,
	type StoredQueueTicket,
} from "../matchmaking";
import { seatCap } from "../matchmaking-plan";
import type { QueuePlayer } from "./queue-model";
import type { QueueRuntime } from "./queue-runtime";

// Queue conduct (game-data conduct.ts) as the queue applies it: mercs in a
// cooldown cannot queue, a merc who leaves the queue once their match is
// ready declined it, and a merc whose held slot ran out without them joining
// missed it. Neither counts when nobody else waited on the match.

/** Expired holds are judged at most this often. */
export const MISSED_SWEEP_MS = 10_000;

/** Refuses mercs in a queue cooldown (conduct-store.ts). */
export const conductGate = (
	runtime: QueueRuntime,
	now: number,
	players: readonly QueuePlayer[]
) =>
	Effect.gen(function* () {
		const refusal = yield* runtime.database.run((db) =>
			conductQueueRefusal(
				db,
				players.map((player) => player.steamId),
				now,
				new Map(players.map((player) => [player.steamId, player.displayName]))
			)
		);
		if (refusal) {
			return yield* Effect.fail(
				new ApiError({ message: refusal, status: 403 })
			);
		}
	});

/**
 * True while the ticket's match is ready and its merc has not joined: the
 * slot is held, the server is not loading a mission, and no arrival came.
 */
export function waitsOnReadyMatch(
	ticket: Pick<StoredQueueTicket, "match">,
	now: number
): boolean {
	return (
		hasHeldSlot(ticket, now) &&
		!ticket.match.preparingSince &&
		!ticket.match.arrivedAt
	);
}

/**
 * Whether someone besides the merc waited on their match: mercs on its
 * server when it was found or now, or other mercs matched to it. Nobody
 * waits on a server that went quiet: it crashed, and the match with it, as
 * for a missed one (couldHaveJoined).
 */
const someoneWaited = (
	runtime: QueueRuntime,
	ticket: StoredQueueTicket & { match: StoredQueueMatch },
	now: number
) =>
	Effect.gen(function* () {
		const { match } = ticket;
		const heartbeat = yield* runtime.database.run((db) =>
			db
				.collection<StoredServerHeartbeat>("renown_server_heartbeats")
				.findOne({ serverId: match.serverId })
		);
		const there = mercsOnServer(heartbeat, now);
		if (there === null) {
			return false;
		}
		if (there > 0 || (match.playersAtHold ?? 0) > 0) {
			return true;
		}
		// Party members, or other mercs the queue sent to the same server.
		const others = yield* runtime.tickets((collection) =>
			collection.countDocuments({
				_id: { $ne: ticket._id },
				"match.serverId": match.serverId,
			})
		);
		return others > 0;
	});

/**
 * Counts a decline for the merc who left the queue, when their match was
 * ready. Leaving while the queue still searches costs nothing, and so does
 * leaving within DECLINE_GRACE_MS of the match being found (a slip), or a
 * match nobody else waited on. Call it before any party member's ticket goes.
 */
export const noteDecline = (
	runtime: QueueRuntime,
	ticket: StoredQueueTicket | null,
	now: number
) =>
	Effect.gen(function* () {
		if (!(ticket && waitsOnReadyMatch(ticket, now) && ticket.match)) {
			return;
		}
		const { match } = ticket;
		// Every ready match is held for MATCH_HOLD_MS from when it was found
		// (queue-seats.ts), so this is when the merc was told.
		const foundAt = match.expiresAt.getTime() - MATCH_HOLD_MS;
		if (now - foundAt < DECLINE_GRACE_MS) {
			return;
		}
		const waited = yield* someoneWaited(
			runtime,
			{ ...ticket, match },
			now
		).pipe(Effect.orElseSucceed(() => true));
		if (!waited) {
			return;
		}
		yield* runtime.database
			.run((db) =>
				recordOffence(
					db,
					{
						key: `declined:${match.serverId}:${match.expiresAt.getTime()}`,
						reason: "declined",
						steamId: ticket._id,
					},
					now
				)
			)
			.pipe(Effect.ignore);
	});

/**
 * Whether the merc of an expired hold could have joined: the server kept
 * reporting and had room. A server that went quiet or filled up with
 * strangers is not the merc's fault.
 */
export function couldHaveJoined(
	heartbeat: StoredServerHeartbeat | undefined,
	expiredAt: number
): boolean {
	if (!heartbeat) {
		return false;
	}
	if (expiredAt - heartbeat.syncedAt.getTime() > SEAT_FRESH_MS) {
		return false;
	}
	return heartbeat.players < seatCap(heartbeat.maxPlayers);
}

/**
 * Judges the tickets whose held slot ran out: a merc who never arrived
 * missed the match, unless the server was gone or full, or nobody was on it. Every judged ticket
 * is done and goes. Runs at most every MISSED_SWEEP_MS.
 */
export const settleMissedHolds = (
	runtime: QueueRuntime,
	now: number,
	heartbeats: readonly StoredServerHeartbeat[]
) =>
	Effect.gen(function* () {
		// A clock set back (a test, a host time fix) does not stop the sweep.
		const since = now - runtime.conductSweep.at;
		if (since >= 0 && since < MISSED_SWEEP_MS) {
			return;
		}
		runtime.conductSweep.at = now;
		const expired = yield* runtime.tickets((collection) =>
			collection
				.find({ "match.expiresAt": { $lte: new Date(now) } })
				.limit(200)
				.toArray()
		);
		for (const ticket of expired) {
			yield* judgeExpiredHold(runtime, ticket, now, heartbeats);
		}
	});

/**
 * The player's own ticket, whose hold ran out, as their browser finds it:
 * judged at once with the latest report of its server.
 */
export const judgeOwnExpiredHold = (
	runtime: QueueRuntime,
	ticket: StoredQueueTicket,
	now: number
) =>
	Effect.gen(function* () {
		const serverId = ticket.match?.serverId;
		const heartbeat = serverId
			? yield* runtime.database.run((db) =>
					db
						.collection<StoredServerHeartbeat>("renown_server_heartbeats")
						.findOne({ serverId })
				)
			: null;
		yield* judgeExpiredHold(runtime, ticket, now, heartbeat ? [heartbeat] : []);
	});

/** The player's standing with the queue; null for a visitor. */
export const conductOf = (
	runtime: QueueRuntime,
	steamId: string | undefined,
	now: number
) =>
	steamId
		? runtime.database
				.run((db) => readConduct(db, steamId, now))
				.pipe(Effect.orElseSucceed((): QueueConduct | null => null))
		: Effect.succeed<QueueConduct | null>(null);

/** One ticket whose hold ran out: counts a missed match if it was one, then drops it. */
export const judgeExpiredHold = (
	runtime: QueueRuntime,
	ticket: StoredQueueTicket,
	now: number,
	heartbeats: readonly StoredServerHeartbeat[]
) =>
	Effect.gen(function* () {
		const { match } = ticket;
		if (!match || hasHeldSlot(ticket, now)) {
			return;
		}
		const heartbeat = heartbeats.find(
			(entry) => entry.serverId === match.serverId
		);
		// Nobody waited on an empty server: the merc's party never came either.
		const someoneThere =
			(match.playersAtHold ?? 0) > 0 || (heartbeat?.players ?? 0) > 0;
		const missed =
			!(match.arrivedAt || match.preparingSince) &&
			someoneThere &&
			couldHaveJoined(heartbeat, match.expiresAt.getTime());
		if (missed) {
			yield* runtime.database
				.run((db) =>
					recordOffence(
						db,
						{
							key: `noshow:${match.serverId}:${match.expiresAt.getTime()}`,
							reason: "no_show",
							steamId: ticket._id,
						},
						now
					)
				)
				.pipe(Effect.ignore);
			yield* Effect.logInfo(
				`Counted a missed match on ${match.serverId} for a queued merc`
			);
		}
		// Only the same expired hold: the merc may have queued again.
		yield* runtime.tickets((collection) =>
			collection.deleteOne({
				_id: ticket._id,
				"match.expiresAt": match.expiresAt,
			})
		);
		runtime.answers.forget(ticket._id);
	});
