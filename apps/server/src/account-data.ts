import type { AccountDataHandler } from "@renown/auth/lib/account-join";
import type { Collection, Db } from "mongodb";

import {
	ANNOUNCEMENT_MARKS,
	type StoredAnnouncementMark,
} from "./announcement-store";
import type { StoredEnlistment } from "./enlistment";
import { isDuplicateKey } from "./lib/mongo-once";
import { joinPlayerMissions } from "./player-mission-store";
import type { StoredProfile } from "./portal-store";
import { joinPushSettings } from "./push/push-store";
import {
	ENLISTMENTS,
	RECRUIT_DRIVES,
	type StoredRecruitDrive,
} from "./recruit-drive-model";
import { joinRecruitPayout } from "./recruit-payout-join";
import type { StoredShowcase } from "./showcase-store";
import { carryStaffBan } from "./staff-bans";
import { joinTickets } from "./tickets/ticket-join";

// What follows an account when its owner connects Steam, or when an
// email-only account and a Steam account of one person are joined. The sign-in
// rows are Better Auth's and move in `@renown/auth`; the records here are the
// few the API keeps per site account and not per Steam ID. Every step can run
// again after a join that stopped half way.

const PROFILES = "renown_profiles";
const SHOWCASES = "renown_showcases";

type Join = { fromUserId: string; intoUserId: string; steamId: string };

/** A place on the list; one that is being removed holds its call-up here. */
type JoiningEnlistment = StoredEnlistment & {
	movingCallUp?: { code: string | null; handle: string | null };
};

/** The referrer to keep; never one of the two accounts that become one. */
function keptReferrer(
	join: Join,
	...referrers: (string | null | undefined)[]
): string | null {
	const kept = referrers.find(
		(referrer) =>
			typeof referrer === "string" &&
			referrer !== join.fromUserId &&
			referrer !== join.intoUserId
	);
	return kept ?? null;
}

/** A write of a unique name, left out when another merc has the name by now. */
async function unlessTaken(write: Promise<unknown>): Promise<void> {
	try {
		await write;
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
	}
}

/**
 * Hands over the call-up code and name the staying account lacks. Both are
 * unique on the list, so the other place gives them up first. It notes them
 * until it is removed: a join that stopped in between still finds them.
 */
async function moveCallUp(
	enlistments: Collection<JoiningEnlistment>,
	join: Join,
	from: JoiningEnlistment
): Promise<void> {
	const code = from.movingCallUp?.code ?? from.callUpCode ?? null;
	const handle = from.movingCallUp?.handle ?? from.callUpHandle ?? null;
	if (!(code || handle)) {
		return;
	}
	await enlistments.updateOne(
		{ _id: join.fromUserId },
		{
			$set: {
				callUpCode: null,
				callUpHandle: null,
				movingCallUp: { code, handle },
			},
		}
	);
	if (code) {
		await unlessTaken(
			enlistments.updateOne(
				{ _id: join.intoUserId, callUpCode: { $in: [null] } },
				{ $set: { callUpCode: code } }
			)
		);
	}
	if (handle) {
		await unlessTaken(
			enlistments.updateOne(
				{ _id: join.intoUserId, callUpHandle: { $in: [null] } },
				{ $set: { callUpHandle: handle } }
			)
		);
	}
}

/**
 * One place on the list for the two accounts: the earlier one. The staying
 * account's own answers win; what it never set comes from the other.
 */
async function joinEnlistments(db: Db, join: Join, now: Date): Promise<void> {
	const enlistments = db.collection<JoiningEnlistment>(ENLISTMENTS);
	const from = await enlistments.findOne({ _id: join.fromUserId });
	if (from) {
		const into = await enlistments.findOne({ _id: join.intoUserId });
		const first = into && into.number < from.number ? into : from;
		await enlistments.replaceOne(
			{ _id: join.intoUserId },
			{
				callUpCode: into?.callUpCode ?? null,
				callUpHandle: into?.callUpHandle ?? null,
				email: into?.email ?? from.email,
				enlistedAt: first.enlistedAt,
				name: into?.name ?? from.name,
				number: first.number,
				referredBy: keptReferrer(join, into?.referredBy, from.referredBy),
				region: into?.region ?? from.region,
				steamId: join.steamId,
				updatedAt: now,
			},
			{ upsert: true }
		);
		await moveCallUp(enlistments, join, from);
		await enlistments.deleteOne({ _id: join.fromUserId });
	}
	// Recruits the removed account brought in now count for the one that stays.
	const recruits = await enlistments
		.find({ referredBy: join.fromUserId })
		.toArray();
	for (const recruit of recruits) {
		await enlistments.updateOne(
			{ _id: recruit._id },
			{
				$set: {
					referredBy: recruit._id === join.intoUserId ? null : join.intoUserId,
				},
			}
		);
	}
}

/** One drive for the two accounts: the better of each count, every claim. */
async function joinRecruitDrives(db: Db, join: Join, now: Date): Promise<void> {
	const drives = db.collection<StoredRecruitDrive>(RECRUIT_DRIVES);
	const from = await drives.findOne({ _id: join.fromUserId });
	if (!from) {
		return;
	}
	const into = await drives.findOne({ _id: join.intoUserId });
	const latest =
		into && into.lastCheckInDay >= from.lastCheckInDay ? into : from;
	await drives.replaceOne(
		{ _id: join.intoUserId },
		{
			bestStreak: Math.max(from.bestStreak, into?.bestStreak ?? 0),
			checkInTotal: Math.max(from.checkInTotal, into?.checkInTotal ?? 0),
			claimed: [...new Set([...(into?.claimed ?? []), ...from.claimed])],
			lastCheckInDay: latest.lastCheckInDay,
			streak: latest.streak,
			updatedAt: now,
		},
		{ upsert: true }
	);
	await drives.deleteOne({ _id: join.fromUserId });
}

/** The staying account keeps its own profile; without one it takes the other's. */
async function joinProfiles(db: Db, join: Join): Promise<void> {
	const profiles = db.collection<StoredProfile>(PROFILES);
	const from = await profiles.findOne({ _id: join.fromUserId });
	if (!from) {
		return;
	}
	if (!(await profiles.findOne({ _id: join.intoUserId }))) {
		// An upsert takes its _id from the filter.
		const { _id: _fromId, ...profile } = from;
		await profiles.replaceOne({ _id: join.intoUserId }, profile, {
			upsert: true,
		});
	}
	await profiles.deleteOne({ _id: join.fromUserId });
}

/**
 * The staying account keeps its own showcase; with an empty shelf or none it
 * takes the other's. A read shows only what the merc owns (showcase-store.ts).
 */
async function joinShowcases(db: Db, join: Join): Promise<void> {
	const showcases = db.collection<StoredShowcase>(SHOWCASES);
	const from = await showcases.findOne({ _id: join.fromUserId });
	if (!from) {
		return;
	}
	const into = await showcases.findOne({ _id: join.intoUserId });
	if (!into?.slots.length && from.slots.length > 0) {
		await showcases.replaceOne(
			{ _id: join.intoUserId },
			{
				slots: from.slots,
				steamId: join.steamId,
				updatedAt: from.updatedAt,
			},
			{ upsert: true }
		);
	}
	await showcases.deleteOne({ _id: join.fromUserId });
}

/**
 * An account without Steam keeps what it read or dismissed under `user:<id>`;
 * with Steam it is kept under the Steam ID. The marks move, so an announcement
 * that was dismissed on either account stays dismissed.
 */
async function moveAnnouncementMarks(
	db: Db,
	userId: string,
	steamId: string
): Promise<void> {
	const marks = db.collection<StoredAnnouncementMark>(ANNOUNCEMENT_MARKS);
	const old = await marks.find({ owner: `user:${userId}` }).toArray();
	for (const mark of old) {
		const _id = `${steamId}:${mark.announcementId}`;
		if (await marks.findOne({ _id })) {
			if (mark.dismissedAt) {
				await marks.updateOne(
					{ _id, dismissedAt: null },
					{ $set: { dismissedAt: mark.dismissedAt } }
				);
			}
		} else {
			const { _id: _oldId, ...kept } = mark;
			await marks.replaceOne(
				{ _id },
				{ ...kept, owner: steamId },
				{ upsert: true }
			);
		}
		await marks.deleteOne({ _id: mark._id });
	}
}

/** Moves the records of a removed email-only account to the Steam account. */
export async function joinAccountData(
	db: Db,
	join: Join,
	now = new Date()
): Promise<void> {
	await joinEnlistments(db, join, now);
	await joinRecruitDrives(db, join, now);
	await joinRecruitPayout(db, join, now);
	await joinProfiles(db, join);
	await joinShowcases(db, join);
	await moveAnnouncementMarks(db, join.fromUserId, join.steamId);
	await joinTickets(db, join);
	await joinPlayerMissions(db, join);
	await joinPushSettings(db, join, now);
}

/** An account connected Steam: its place on the list is a Steam one now. */
export async function noteSteamLinked(
	db: Db,
	input: { steamId: string; userId: string },
	now = new Date()
): Promise<void> {
	await db
		.collection<StoredEnlistment>(ENLISTMENTS)
		.updateOne(
			{ _id: input.userId },
			{ $set: { steamId: input.steamId, updatedAt: now } }
		);
	await moveAnnouncementMarks(db, input.userId, input.steamId);
}

/** What the sign-in package calls when accounts connect or join. */
export function accountDataHandler(db: Db): AccountDataHandler {
	return {
		carryBan: (input) => carryStaffBan(db, input, new Date()),
		join: (join) => joinAccountData(db, join),
		steamLinked: (input) => noteSteamLinked(db, input),
	};
}
