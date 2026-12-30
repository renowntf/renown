import {
	currentServerId,
	DEFAULT_ADMIN_CONFIG,
	type RenownAdminConfig,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { type StoredXpGrant, XP_GRANTS } from "./birthday-records";
import { storedConfigOf } from "./config-store";
import { nonNegativeNumber, type StoredServerProgress } from "./domain";
import {
	RECRUIT_PAYOUTS,
	type StoredRecruitPayout,
} from "./recruit-drive-model";
import { seasonInForce } from "./tunables-store";

// XP a merc earned on the site (daily duty, community goals, cake slices, the
// recruitment drive) counts in their level at once (#133). The game server
// they next play on still adds it to its own count, so it may be counted here
// only until that server's report holds it:
//
// - a grant no server has taken yet is not in any report;
// - a server takes grants with the answer to a report, so the XP is in its
//   NEXT report. Until that one lands the grant still counts here, or the
//   level would drop for a moment;
// - a grant out with an id (xp-grant-delivery.ts) is in no report until the
//   plugin says that it paid that id: it counts here all that time.
//
// It always counts in the career level, and in the season level of the season
// it is dated in (#136): the day it was earned, or the day a server took it
// into its own season count. A merc who never plays keeps last season's site
// XP in their career only.

/** A merc's site XP that no game server's report holds yet. */
export interface SiteXp {
	/** All of it, for the career level. */
	career: number;
	/**
	 * What of it is dated in the season asked for; all of it when every
	 * season's XP counts (null), none when no season was asked for.
	 */
	season: number;
}

/** When the API took a row's report; older rows only have the server's clock. */
function receivedAt(row: StoredServerProgress): number {
	return (row.receivedAt ?? row.syncedAt)?.getTime() ?? 0;
}

/** Admin's season schedule; the defaults when it cannot be read. */
async function seasonSchedule(
	db: Db
): Promise<Pick<RenownAdminConfig, "season" | "tunables">> {
	try {
		return await storedConfigOf(db);
	} catch {
		return DEFAULT_ADMIN_CONFIG;
	}
}

interface Dated {
	at: Date | null;
	steamId: string;
	xp: number;
}

/**
 * The day site XP counts in a season: the day a server took it into its own
 * season count, else the day it was earned; null when it has neither.
 */
function datedAt(
	earnedAt: Date | undefined,
	takenAt: Date | null
): Date | null {
	const at = takenAt instanceof Date ? takenAt : earnedAt;
	return at instanceof Date && Number.isFinite(at.getTime()) ? at : null;
}

/**
 * Each merc's site XP that no game server's report holds yet, above 0.
 * `rows` are all the progress rows of these mercs. `seasonNumber` is the
 * season whose XP counts (the season in force), null when every season's
 * does, and left out when only the career XP is wanted.
 */
export async function readSiteXp(
	db: Db,
	steamIds: readonly string[],
	rows: readonly StoredServerProgress[],
	seasonNumber?: number | null
): Promise<Map<string, SiteXp>> {
	if (steamIds.length === 0) {
		return new Map();
	}
	// A renamed server's newest report counts, under either of its ids (#222).
	const reported = new Map<string, number>();
	for (const row of rows) {
		const key = `${row.steamId}:${currentServerId(row.serverId ?? "")}`;
		reported.set(key, Math.max(reported.get(key) ?? 0, receivedAt(row)));
	}
	const since = new Date(Math.min(...reported.values(), Date.now()));
	const who = { steamId: { $in: [...steamIds] } };
	const grants = db.collection<StoredXpGrant>(XP_GRANTS);
	const payouts = db.collection<StoredRecruitPayout>(RECRUIT_PAYOUTS);
	const [owed, taken, out, driveOwed, driveTaken] = await Promise.all([
		grants.find({ ...who, paidAt: null }).toArray(),
		grants.find({ ...who, paidAt: { $gte: since } }).toArray(),
		grants.find({ ...who, deliveryId: { $ne: null } }).toArray(),
		payouts.find({ ...who, announcedAt: null }).toArray(),
		payouts.find({ ...who, announcedAt: { $gte: since } }).toArray(),
	]);
	const counted: Dated[] = [];
	const count = (
		steamId: string,
		xp: number,
		earnedAt: Date | undefined,
		takenAt: Date | null,
		takenBy: string | null,
		unanswered = false
	) => {
		const report = reported.get(`${steamId}:${currentServerId(takenBy ?? "")}`);
		if (
			!unanswered &&
			takenAt instanceof Date &&
			(report === undefined || report > takenAt.getTime())
		) {
			return;
		}
		const amount = Math.floor(nonNegativeNumber(xp));
		if (amount > 0) {
			counted.push({ at: datedAt(earnedAt, takenAt), steamId, xp: amount });
		}
	};
	// Each grant once, also when it moved on between these reads.
	const each = new Map(
		[...owed, ...taken, ...out].map((grant) => [grant._id, grant])
	);
	for (const grant of each.values()) {
		count(
			grant.steamId,
			grant.xp,
			grant.createdAt,
			grant.paidAt,
			grant.paidBy,
			typeof grant.deliveryId === "string"
		);
	}
	for (const payout of [...driveOwed, ...driveTaken]) {
		count(
			payout.steamId,
			payout.xp,
			payout.struckAt,
			payout.announcedAt,
			payout.announcedBy
		);
	}
	const schedule =
		typeof seasonNumber === "number" && counted.length > 0
			? await seasonSchedule(db)
			: null;
	const inSeason = (at: Date | null) => {
		if (schedule === null) {
			return seasonNumber === null;
		}
		// XP with no date of its own is taken as earned now.
		return seasonInForce(schedule, at ?? new Date()).number === seasonNumber;
	};
	return addUp(counted, inSeason);
}

/** Each merc's XP, and what of it `inSeason` holds dated in the season. */
function addUp(
	counted: readonly Dated[],
	inSeason: (at: Date | null) => boolean
): Map<string, SiteXp> {
	const total = new Map<string, SiteXp>();
	for (const { at, steamId, xp } of counted) {
		const sum = total.get(steamId) ?? { career: 0, season: 0 };
		sum.career += xp;
		if (inSeason(at)) {
			sum.season += xp;
		}
		total.set(steamId, sum);
	}
	return total;
}
