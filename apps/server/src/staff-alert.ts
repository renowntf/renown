import type { Db } from "mongodb";

import { notifyDb } from "./notification-store";
import { allAdmins, staffServerRows } from "./staff-store";

// Tells staff when a game server stops fetching its staff list. The server
// fails open (staff_sync.sp keeps its last good list and lets everyone join),
// so nothing breaks for players, but bans and admin changes stop reaching it.
// Owners and admins get one notification per outage, linking to the staff
// page, where the server's row is marked too. A server that never synced is
// not new to anyone and is only marked on the page.

/** How often the API looks for servers that stopped syncing. */
export const STAFF_ALERT_EVERY = "5 minutes";

/** Notifies staff of each server whose sync went stale. Answers how many cards were written. */
export async function alertStaleStaffSync(
	db: Db,
	serverIds: readonly string[],
	now: Date
): Promise<number> {
	const stale = (await staffServerRows(db, serverIds, now)).filter(
		(server) => server.stale && server.lastSyncAt !== null
	);
	if (stale.length === 0) {
		return 0;
	}
	const staff = [
		...new Set(
			(await allAdmins(db))
				.filter((admin) => admin.role === "owner" || admin.role === "admin")
				.map((admin) => admin.steamId)
		),
	];
	let written = 0;
	for (const server of stale) {
		const since = new Date(server.lastSyncAt ?? now).toISOString();
		for (const steamId of staff) {
			const wrote = await notifyDb(
				db,
				steamId,
				{
					body: `${server.label} has not fetched its admins and bans since ${since.slice(11, 16)} UTC. Players can still join with its last good list; new bans and admin changes wait until it syncs again.`,
					dedupeKey: `staff-sync:${server.id}:${since}`,
					kind: "announcement",
					link: "/admin/servers/staff",
					title: `Staff sync stopped on ${server.label}`,
				},
				now
			);
			written += wrote ? 1 : 0;
		}
	}
	return written;
}
