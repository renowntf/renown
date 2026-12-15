import type { Db } from "mongodb";

import { type StoredXpGrant, XP_GRANTS } from "./birthday-records";
import { nonNegativeNumber, type StoredServerProgress } from "./domain";
import {
	RECRUIT_PAYOUTS,
	type StoredRecruitPayout,
} from "./recruit-drive-model";

// XP a merc earned on the site (daily duty, community goals, cake slices, the
// recruitment drive) counts in their level at once (#133). The game server
// they next play on still adds it to its own count, so it may be counted here
// only until that server's report holds it:
//
// - a grant no server has taken yet is not in any report;
// - a server takes grants with the answer to a report, so the XP is in its
//   NEXT report. Until that one lands the grant still counts here, or the
//   level would drop for a moment.

/** When the API took a row's report; older rows only have the server's clock. */
function receivedAt(row: StoredServerProgress): number {
	return (row.receivedAt ?? row.syncedAt)?.getTime() ?? 0;
}

/**
 * Each merc's site XP that no game server's report holds yet, above 0.
 * `rows` are all the progress rows of these mercs.
 */
export async function readSiteXp(
	db: Db,
	steamIds: readonly string[],
	rows: readonly StoredServerProgress[]
): Promise<Map<string, number>> {
	const total = new Map<string, number>();
	if (steamIds.length === 0) {
		return total;
	}
	const reported = new Map(
		rows.map((row) => [`${row.steamId}:${row.serverId}`, receivedAt(row)])
	);
	const since = new Date(Math.min(...reported.values(), Date.now()));
	const who = { steamId: { $in: [...steamIds] } };
	const grants = db.collection<StoredXpGrant>(XP_GRANTS);
	const payouts = db.collection<StoredRecruitPayout>(RECRUIT_PAYOUTS);
	const [owed, taken, driveOwed, driveTaken] = await Promise.all([
		grants.find({ ...who, paidAt: null }).toArray(),
		grants.find({ ...who, paidAt: { $gte: since } }).toArray(),
		payouts.find({ ...who, announcedAt: null }).toArray(),
		payouts.find({ ...who, announcedAt: { $gte: since } }).toArray(),
	]);
	const count = (
		steamId: string,
		xp: number,
		takenAt: Date | null,
		takenBy: string | null
	) => {
		const report = reported.get(`${steamId}:${takenBy}`);
		if (
			takenAt instanceof Date &&
			(report === undefined || report > takenAt.getTime())
		) {
			return;
		}
		const amount = Math.floor(nonNegativeNumber(xp));
		if (amount > 0) {
			total.set(steamId, (total.get(steamId) ?? 0) + amount);
		}
	};
	for (const grant of [...owed, ...taken]) {
		count(grant.steamId, grant.xp, grant.paidAt, grant.paidBy);
	}
	for (const payout of [...driveOwed, ...driveTaken]) {
		count(payout.steamId, payout.xp, payout.announcedAt, payout.announcedBy);
	}
	return total;
}
