import { PLAY_PATH } from "@renown/game-data";
import { Clock, Effect } from "effect";

import { hasHeldSlot, type StoredQueueTicket } from "../matchmaking";
import { notifyDb } from "../notification-store";
import { dequeuePlayers } from "./queue-leave";
import type { QueueLook } from "./queue-model";
import type { QueueRuntime } from "./queue-runtime";
import { lookAtQueue, type makeIdleView } from "./queue-view";

// A server that did not start (azure-fleet.ts) must not keep its players in
// line for nothing. They leave the queue with a message, the whole party at
// once, and may queue again once a server can be started.

/** More mercs than one party ever has. */
const PARTY_MAX = 20;

const partyTickets = (runtime: QueueRuntime, partyId: string) =>
	runtime.tickets((collection) =>
		collection.find({ partyId }).limit(PARTY_MAX).toArray()
	);

/** Tells these mercs why they are out of the queue. It never fails. */
const tellGaveUp = (
	runtime: QueueRuntime,
	gone: readonly StoredQueueTicket[],
	failedAt: number,
	now: number
) =>
	runtime.database
		.run(async (db) => {
			for (const ticket of gone) {
				await notifyDb(
					db,
					ticket._id,
					{
						body: "The game server could not start, so you left the queue. Try again later.",
						data: { steamId: ticket._id },
						dedupeKey: `queue_left:start-failed:${ticket._id}:${failedAt}`,
						kind: "queue_left",
						link: PLAY_PATH,
					},
					new Date(now)
				);
			}
		})
		.pipe(Effect.ignore);

/**
 * A player's look at the queue (queue-view.ts). When the server they wait for
 * failed to start and no other can take them, they are taken out of the queue
 * and told, and see the queue as somebody who is not in it.
 */
export const lookOrGiveUp = (
	runtime: QueueRuntime,
	steamId: string,
	idle: ReturnType<typeof makeIdleView>
) =>
	Effect.gen(function* () {
		const look: QueueLook = yield* lookAtQueue(runtime, steamId, idle);
		const failedAt = look.startFailedAt;
		if (failedAt === undefined) {
			return look;
		}
		const now = yield* Clock.currentTimeMillis;
		const ticket = yield* runtime.tickets((collection) =>
			collection.findOne({ _id: steamId })
		);
		if (!ticket) {
			return look;
		}
		const partyId = ticket.partyId ?? null;
		const party = partyId ? yield* partyTickets(runtime, partyId) : [ticket];
		// Whoever holds a slot on another server keeps it.
		const gone = party.filter((member) => !hasHeldSlot(member, now));
		yield* dequeuePlayers(
			runtime,
			gone.map((member) => member._id),
			gone.length === party.length ? partyId : null
		);
		yield* tellGaveUp(runtime, gone, failedAt, now);
		idle.forget();
		return yield* lookAtQueue(runtime, steamId, idle);
	});
