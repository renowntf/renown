import type { Db } from "mongodb";

import { notifyDb } from "../notification-store";
import { allAdmins } from "../staff-store";
import { tradesOf } from "./trade-model";

// A swap takes a moment. One that is still being made after five minutes,
// with a round of the sweep every minute, needs a person: owners and admins
// get one notification for each, and the log names it.

const STUCK_MS = 5 * 60_000;
const SHOWN = 50;

/** The ids of the trades that are being made for too long. */
export async function stuckTrades(db: Db, now: Date): Promise<string[]> {
	const since = { $lte: new Date(now.getTime() - STUCK_MS) };
	const [swaps, reversals] = await Promise.all([
		tradesOf(db)
			.find({ settlingAt: since, status: "settling" })
			.limit(SHOWN)
			.toArray(),
		tradesOf(db)
			.find({ "reversal.at": since, "reversal.state": "running" })
			.limit(SHOWN)
			.toArray(),
	]);
	return [...new Set([...swaps, ...reversals].map((trade) => trade._id))];
}

/** Tells owners and admins, once for each trade. */
export async function alertStuckTrades(
	db: Db,
	ids: readonly string[],
	now: Date
): Promise<void> {
	if (ids.length === 0) {
		return;
	}
	const staff = new Set(
		(await allAdmins(db))
			.filter((admin) => admin.role === "owner" || admin.role === "admin")
			.map((admin) => admin.steamId)
	);
	for (const id of ids) {
		for (const steamId of staff) {
			await notifyDb(
				db,
				steamId,
				{
					body: `Trade ${id} is being made for more than five minutes. Renown tries again every minute.`,
					dedupeKey: `trade-stuck:${id}`,
					kind: "announcement",
					link: "/admin/players/trades",
					title: "A trade does not finish",
				},
				now
			);
		}
	}
}
