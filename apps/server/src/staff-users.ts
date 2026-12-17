import type { Db, ObjectId } from "mongodb";

import { storedUserIds } from "./steam-account";

// The site accounts behind the Steam IDs of server staff and bans
// (staff-store.ts, staff-ban-store.ts).

/** Rows read at most per list; far more than a staff list holds. */
export const LIST_MAX = 2000;

export interface StoredUser {
	_id: string | ObjectId;
	name?: unknown;
	role?: unknown;
	banned?: unknown;
	banReason?: unknown;
	banExpires?: unknown;
}

interface StoredAccount {
	accountId?: unknown;
	providerId?: unknown;
	userId?: unknown;
}

/** Steam ID by site user id, for the users given. */
export async function steamIdsOfUsers(
	db: Db,
	userIds: readonly string[]
): Promise<Map<string, string>> {
	const steamIds = new Map<string, string>();
	if (userIds.length === 0) {
		return steamIds;
	}
	const accounts = await db
		.collection<StoredAccount>("account")
		.find({
			providerId: "steam",
			userId: { $in: userIds.flatMap(storedUserIds) },
		})
		.limit(userIds.length * 2)
		.toArray();
	for (const account of accounts) {
		if (typeof account.accountId === "string" && account.userId) {
			steamIds.set(String(account.userId), account.accountId);
		}
	}
	return steamIds;
}

/** The site user a Steam ID signed in as, if any. */
export async function userOfSteamId(
	db: Db,
	steamId: string
): Promise<StoredUser | null> {
	const account = await db
		.collection<StoredAccount>("account")
		.findOne({ accountId: steamId, providerId: "steam" });
	if (!account?.userId) {
		return null;
	}
	return await db
		.collection<StoredUser>("user")
		.findOne({ _id: { $in: storedUserIds(String(account.userId)) } });
}

export function userName(user: StoredUser): string {
	return typeof user.name === "string" ? user.name.trim() : "";
}
