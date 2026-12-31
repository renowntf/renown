import {
	addWeaponCounts,
	clampWeaponCounts,
	WEAPON_REPORT_MAX_WEAPONS,
	type WeaponCounts,
	type WeaponStrike,
	weaponForDefindex,
} from "@renown/game-data";
import type { Collection } from "mongodb";

import { claimOnce } from "./lib/mongo-once";

// A game server's weapon report, before weapon-mastery-store.ts adds it to
// the mercs' totals: what it holds, and its row in `renown_weapon_reports`.
//
// The row is keyed serverId:reportId, so a report sent twice is counted once.
// The answer is kept on it, so a retry after a lost answer gets the same news.
// Until then it holds the ranks of each merc counted so far, so a retry after
// an error or a restart goes on with the others.

export const WEAPON_REPORTS = "renown_weapon_reports";

/**
 * How long a report may take to count. One that takes longer was cut off by a
 * restart of the API, and its next retry goes on with it.
 */
const COUNTING_MS = 60_000;

export interface StoredWeaponReport {
	_id: string;
	/**
	 * When the API began to count it, in ms; null once that failed. Rows from
	 * before this was kept have none.
	 */
	claimedAt?: number | null;
	createdAt: Date;
	/** The answer, once the report is counted. */
	news?: WeaponReportNews[];
	/** The new ranks of each merc counted so far, by Steam ID. */
	parts?: Record<string, WeaponStrike[]>;
}

/** One merc's part of a report, before it is folded and cleaned. */
export interface WeaponReportPlayer {
	steamId: string;
	weapons: readonly ({ defindex: number } & Record<string, unknown>)[];
}

export interface WeaponReportNews {
	steamId: string;
	strikes: WeaponStrike[];
}

/**
 * One merc's counts by weapon id: each defindex folded to its weapon
 * (unknown ones dropped), each entry cut to the caps, entries of the same
 * weapon added and cut again, at most `WEAPON_REPORT_MAX_WEAPONS` weapons.
 */
export function foldWeaponReport(
	weapons: WeaponReportPlayer["weapons"]
): Map<string, WeaponCounts> {
	const folded = new Map<string, WeaponCounts>();
	for (const entry of weapons) {
		const weapon = weaponForDefindex(entry.defindex);
		if (!weapon) {
			continue;
		}
		const counts = clampWeaponCounts(entry);
		if (Object.keys(counts).length === 0) {
			continue;
		}
		const seen = folded.get(weapon.id);
		if (!seen && folded.size >= WEAPON_REPORT_MAX_WEAPONS) {
			continue;
		}
		folded.set(
			weapon.id,
			seen ? clampWeaponCounts(addWeaponCounts(seen, counts)) : counts
		);
	}
	return folded;
}

/** What is known of a report when it comes in. */
type ReportClaim =
	/** This request counts it, after the mercs in `parts`. */
	| { parts: Readonly<Record<string, WeaponStrike[]>> }
	/** It was counted before, with this answer. */
	| { news: WeaponReportNews[] };

/**
 * Takes a report for counting: a new one, or one whose counting failed or was
 * cut off by a restart. Throws while another request is still counting it, so
 * the game server sends it again.
 */
export async function claimReport(
	reports: Collection<StoredWeaponReport>,
	reportKey: string,
	now: Date
): Promise<ReportClaim> {
	const claimedAt = now.getTime();
	if (await claimOnce(reports, { _id: reportKey, claimedAt, createdAt: now })) {
		return { parts: {} };
	}
	const first = await reports.findOne({ _id: reportKey });
	if (Array.isArray(first?.news)) {
		return { news: first.news };
	}
	if (first && first.claimedAt === undefined) {
		// From before the parts were kept: nobody knows what it counted.
		return { news: [] };
	}
	const before = first?.claimedAt ?? null;
	if (first && (before === null || claimedAt - before >= COUNTING_MS)) {
		const taken = await reports.updateOne(
			{ _id: reportKey, claimedAt: before },
			{ $set: { claimedAt } }
		);
		if (taken.modifiedCount === 1) {
			return { parts: first.parts ?? {} };
		}
	}
	throw new Error(`Weapon report ${reportKey} is still being counted`);
}
