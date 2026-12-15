import type { Db } from "mongodb";

import { grantEarnedCosmetics } from "../cosmetics-earned";
import { matchContributors } from "./account-links-store";
import {
	BACKFILL_PAGES,
	type GithubReader,
	type MergedPull,
	RECHECK_PAGES,
	readMergedPulls,
} from "./contributors";
import {
	markGithubSynced,
	readGithubSync,
	recordMergedPulls,
} from "./merged-pulls";

// The Contributor badge's check (link-sync.ts runs it every hour): the first
// time, the whole history of merged pull requests in renowntf/renown is read
// once; after that GitHub is read again every six hours, in case a webhook
// delivery was missed. Between reads only the kept pull requests are matched
// to the links. A merc whose link counts now gets the Contributor title at
// once, so the game shows it in chat without waiting for a wallet read. A
// failed GitHub read changes nothing; the next round tries again.

export const RECHECK_EVERY_MS = 6 * 60 * 60_000;

export interface ContributorCheck {
	/** Pull requests GitHub listed this time; null when GitHub was not read. */
	read: number | null;
	/** Steam IDs whose link counts now and did not before. */
	gained: string[];
}

export async function checkContributors(
	db: Db,
	reader: GithubReader,
	now: number
): Promise<ContributorCheck> {
	const sync = await readGithubSync(db);
	const backfill = sync.backfilledAt === null;
	const due =
		backfill ||
		sync.checkedAt === null ||
		now - sync.checkedAt.getTime() >= RECHECK_EVERY_MS;
	let read: MergedPull[] | null = null;
	let failure: unknown = null;
	if (due) {
		try {
			read = await readMergedPulls(
				reader,
				backfill ? BACKFILL_PAGES : RECHECK_PAGES
			);
			await recordMergedPulls(db, read, new Date(now));
			await markGithubSynced(db, new Date(now), backfill);
		} catch (error) {
			// The kept pull requests still match the links below.
			failure = error;
		}
	}
	const gained = await matchContributors(db, now);
	for (const steamId of gained) {
		await grantEarnedCosmetics(db, steamId, new Date(now));
	}
	if (failure) {
		throw failure;
	}
	return { gained, read: read ? read.length : null };
}
