import type { ApplicationSignals } from "@renown/game-data";
import type { Db, ObjectId } from "mongodb";

import { latestServerProgress } from "../progress-reads";
import { BANS, inForce, type StoredBan } from "../staff-ban-store";
import { storedUserIds } from "../steam-account";

// What the server knows about a merc who applies (game-data applications.ts
// checks it): the time played their page shows too, the day their account was
// made, and their newest ban on the game servers or the site. A ban staff
// lifted is deleted, so it counts no more; one that ended by itself does.

interface StoredUser {
	_id: string | ObjectId;
	banExpires?: Date | null;
	banned?: boolean | null;
	createdAt?: Date;
}

function banEnd(expiresAt: unknown, now: Date): number {
	return inForce(expiresAt, now)
		? Number.POSITIVE_INFINITY
		: (expiresAt as Date).getTime();
}

export async function readApplicationSignals(
	db: Db,
	merc: { steamId: string; userId: string },
	now: Date
): Promise<ApplicationSignals> {
	const [progress, user, ban] = await Promise.all([
		latestServerProgress(db, merc.steamId),
		db
			.collection<StoredUser>("user")
			.findOne({ _id: { $in: storedUserIds(merc.userId) } }),
		db.collection<StoredBan>(BANS).findOne({ _id: merc.steamId }),
	]);
	const ends = [
		...(ban ? [banEnd(ban.expiresAt, now)] : []),
		...(user?.banned ? [banEnd(user.banExpires, now)] : []),
	];
	const played = progress?.stats?.timePlayedSeconds;
	return {
		accountMadeAt:
			user?.createdAt instanceof Date ? user.createdAt.getTime() : null,
		banEndsAt: ends.length > 0 ? Math.max(...ends) : null,
		playedSeconds:
			typeof played === "number" && Number.isFinite(played) && played > 0
				? played
				: 0,
	};
}
