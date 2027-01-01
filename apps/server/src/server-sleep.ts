import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";

// A server Renown put to sleep (services/alchemy-fleet-idle.ts) still has its
// last report in the database, fresh for up to 3 minutes. `asleepAt` on that
// row says the report is from before the sleep, so the server list, the live
// counts, the watch page and whoever takes an empty server leave it out at
// once (#944). So does the queue, which also asks the fleet for a server that
// fell asleep by itself (services/queue-view.ts).
//
// The mark goes with the next real report: a server that wakes up is offered
// again from its first heartbeat.

const HEARTBEATS = "renown_server_heartbeats";

/**
 * A server on its way down may still send a report or two, and one may have
 * been under way. For this long they leave the mark. After it a server that
 * still reports did not go to sleep, and shows again. The fleet waits as long
 * before it sends a sleep again.
 */
const GOING_DOWN_MS = 120_000;

type AsleepRow = Pick<StoredServerHeartbeat, "asleepAt">;

/** Whether the last report of a server is from before it was put to sleep. */
export function isAsleep(row: AsleepRow): boolean {
	return row.asleepAt instanceof Date;
}

/**
 * Whether a new report ends the sleep of the stored row. A server that woke up
 * counts its reports from the start again, so a lower number is a new run. A
 * higher one is still the run that was put to sleep: only a merc on it, or
 * GOING_DOWN_MS gone by, says that it did not sleep after all.
 */
export function endsSleep(
	stored: Readonly<Record<string, unknown>> | null | undefined,
	report: { players: number; sequence: number },
	now: number
): boolean {
	if (!(stored?.asleepAt instanceof Date)) {
		return false;
	}
	const sameRun =
		typeof stored.sequence === "number" && report.sequence > stored.sequence;
	return !(
		sameRun &&
		report.players <= 0 &&
		now - stored.asleepAt.getTime() < GOING_DOWN_MS
	);
}

/** Marks a server that was put to sleep. */
export async function markAsleep(
	db: Db,
	serverId: string,
	at: Date
): Promise<void> {
	await db
		.collection(HEARTBEATS)
		.updateOne({ serverId }, { $set: { asleepAt: at } });
}

/** The servers that sleep since their last report. One row per server. */
export async function asleepServers(db: Db): Promise<Set<string>> {
	const rows = await db
		.collection<StoredServerHeartbeat>(HEARTBEATS)
		.find({ asleepAt: { $ne: null } }, { projection: { serverId: 1 } })
		.limit(500)
		.toArray();
	return new Set(rows.map((row) => row.serverId));
}
