import type { StaffServer } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { ONLINE_WINDOW_MS } from "./activity-store";
import type { StoredServerHeartbeat } from "./domain";
import { notifyDb, type NotifyInput } from "./notification-store";
import { asleepServers } from "./server-sleep";
import { Database } from "./services/database";
import { GameServers } from "./services/game-servers";
import { staffServerRows, staffToTell } from "./staff-store";

// Tells staff when a game server stops fetching its staff list. Owners and
// admins get one notification per outage, and it says which of two it is:
//
//   the server still reports  it fails open (staff_sync.sp keeps its last good
//                             list and lets everyone join), but bans and admin
//                             changes stop reaching it
//   it sends no report        it is down or cut off, so nobody may get in
//
// A server that Renown put to sleep is fine. One that never synced is not new
// to anyone and is only marked on the staff page.

/** How often the API looks for servers that stopped syncing. */
const LOOK_EVERY = "5 minutes";
/** A server that is gone for longer than this is not news. */
const NEWS_MS = 24 * 60 * 60_000;

const clock = (at: Date) => `${at.toISOString().slice(11, 16)} UTC`;

function syncCard({ id, label }: StaffServer, since: Date): NotifyInput {
	return {
		body: `${label} has not fetched its admins and bans since ${clock(since)}. Players can still join with its last good list; new bans and admin changes wait until it syncs again.`,
		dedupeKey: `staff-sync:${id}:${since.toISOString()}`,
		kind: "announcement",
		link: "/admin/servers/staff",
		title: `Staff sync stopped on ${label}`,
	};
}

function downCard({ id, label }: StaffServer, since: Date): NotifyInput {
	return {
		body: `${label} has sent no report since ${clock(since)}. It may be down or cut off, so players may not get in.`,
		dedupeKey: `server-down:${id}:${since.toISOString()}`,
		kind: "announcement",
		link: "/admin/servers",
		title: `${label} does not answer`,
	};
}

/** When each of these servers sent its last report. */
async function lastReports(
	db: Db,
	serverIds: readonly string[]
): Promise<Map<string, Date>> {
	const rows = await db
		.collection<StoredServerHeartbeat>("renown_server_heartbeats")
		.find({ serverId: { $in: [...serverIds] } })
		.limit(serverIds.length)
		.toArray();
	return new Map(rows.map((row) => [row.serverId, row.syncedAt]));
}

/** Notifies staff of each server whose sync went stale. Answers how many cards were written. */
export async function alertStaleStaffSync(
	db: Db,
	serverIds: readonly string[],
	now: Date
): Promise<number> {
	const asleep = await asleepServers(db);
	const stale = (await staffServerRows(db, serverIds, now)).filter(
		(server) => server.stale && !asleep.has(server.id)
	);
	if (stale.length === 0) {
		return 0;
	}
	const reports = await lastReports(
		db,
		stale.map((server) => server.id)
	);
	const cards = stale.flatMap((server): NotifyInput[] => {
		if (server.lastSyncAt === null) {
			return [];
		}
		const syncedAt = new Date(server.lastSyncAt);
		const reportedAt = reports.get(server.id) ?? syncedAt;
		const silentMs = now.getTime() - reportedAt.getTime();
		if (silentMs <= ONLINE_WINDOW_MS) {
			return [syncCard(server, syncedAt)];
		}
		return silentMs <= NEWS_MS ? [downCard(server, reportedAt)] : [];
	});
	if (cards.length === 0) {
		return 0;
	}
	const staff = await staffToTell(db);
	let written = 0;
	for (const card of cards) {
		for (const steamId of staff) {
			written += (await notifyDb(db, steamId, card, now)) ? 1 : 0;
		}
	}
	return written;
}

/**
 * The looks, forked at start. Each waits first: after an outage of the API
 * the servers need a minute to report again. A failed look changes nothing.
 */
export const staffAlertRounds = Effect.forever(
	Effect.sleep(LOOK_EVERY).pipe(
		Effect.andThen(
			Effect.gen(function* () {
				const gameServers = yield* GameServers;
				const database = yield* Database;
				yield* database.run((db) =>
					alertStaleStaffSync(db, gameServers.ids(), new Date())
				);
			})
		),
		Effect.catchCause((cause) =>
			Effect.logWarning("The staff sync check failed", cause)
		)
	)
);
