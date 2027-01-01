import {
	DEFAULT_TUNABLES,
	effectiveTunables,
	recruitXpWith,
	type TunableValues,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { type StoredXpGrant, XP_GRANTS } from "./birthday-records";
import { storedConfigOf } from "./config-store";
import type { StoredEnlistment } from "./enlistment";
import { insertOnce } from "./lib/mongo-once";
import { earnedEarlyRewards, readRecruitDrive } from "./recruit-drive";
import {
	ENLISTMENTS,
	RECRUIT_PAYOUTS,
	type StoredRecruitPayout,
} from "./recruit-drive-model";

// A merc who did the recruitment drive on an email-only account and played on
// a Steam account first has the Steam account's drive paid already, often
// with next to nothing in it. When the two accounts join, that payout is
// raised to what the joined drive is worth (#1073).

/** The `source` of the XP a join still owes on a payout a server took. */
const SOURCE = "recruit-drive";

async function tunablesInForce(db: Db): Promise<TunableValues> {
	try {
		return effectiveTunables(await storedConfigOf(db));
	} catch {
		return DEFAULT_TUNABLES;
	}
}

/**
 * Raises the staying account's payout to the joined drive: every early reward
 * of both, and the XP. A payout no game server took yet holds the XP itself;
 * one that was taken keeps its XP, and the rest is owed as one XP grant. Runs
 * after the drives and the places on the list are joined, and is safe to run
 * again. Without a payout there is nothing to do: the joined drive is settled
 * whole later.
 */
export async function joinRecruitPayout(
	db: Db,
	join: { fromUserId: string; intoUserId: string },
	now: Date
): Promise<void> {
	const payouts = db.collection<StoredRecruitPayout>(RECRUIT_PAYOUTS);
	const payout = await payouts.findOne({ _id: join.intoUserId });
	const enlistment = await db
		.collection<StoredEnlistment>(ENLISTMENTS)
		.findOne({ _id: join.intoUserId });
	if (!(payout && enlistment)) {
		return;
	}
	const values = await tunablesInForce(db);
	const drive = await readRecruitDrive(db, enlistment, now.getTime());
	const xp = recruitXpWith(drive, values);
	const rewards = [
		...new Set([
			...payout.rewards,
			...earnedEarlyRewards(drive, enlistment, values),
		]),
	];
	await payouts.updateOne({ _id: payout._id }, { $set: { rewards } });
	if (xp <= payout.xp) {
		return;
	}
	const raised = await payouts.updateOne(
		{ _id: payout._id, announcedAt: null },
		{ $set: { xp } }
	);
	if (raised.matchedCount > 0) {
		return;
	}
	const grants = db.collection<StoredXpGrant>(XP_GRANTS);
	const before = await grants
		.find({ source: SOURCE, steamId: payout.steamId })
		.toArray();
	const owed =
		xp - payout.xp - before.reduce((sum, grant) => sum + grant.xp, 0);
	if (owed > 0) {
		await insertOnce(grants, `${SOURCE}:${payout.steamId}:${join.fromUserId}`, {
			createdAt: now,
			label: "Recruitment drive",
			paidAt: null,
			paidBy: null,
			source: SOURCE,
			steamId: payout.steamId,
			xp: owed,
		});
	}
}
