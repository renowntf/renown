import { Effect } from "effect";
import { type Db, ObjectId } from "mongodb";

import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";
import { steamAvatar } from "./steam-avatar";

// The Steam account Better Auth linked to a site account.

const STEAM_ID_PATTERN = /^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/;
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

type StoredAccount = {
	accountId?: string;
	providerId?: string;
	userId?: string | ObjectId;
};

/**
 * The forms an account's `userId` can have in the database for one site
 * account. Better Auth's Mongo adapter stores a reference to a user as an
 * ObjectId when the id is one (every id it makes itself), and as the text
 * otherwise, while a session carries the id as text. A lookup by the text
 * alone finds nothing for an account the Steam sign-in made.
 */
export function storedUserIds(userId: string): (string | ObjectId)[] {
	return OBJECT_ID_PATTERN.test(userId)
		? [userId, new ObjectId(userId)]
		: [userId];
}

/** The Steam ID linked to an account, for code that holds the database. */
export async function findSteamIdForUserDb(
	db: Db,
	userId: string
): Promise<string | undefined> {
	const account = await db.collection<StoredAccount>("account").findOne({
		providerId: "steam",
		userId: { $in: storedUserIds(userId) },
	});
	return account?.providerId === "steam" &&
		typeof account.accountId === "string" &&
		STEAM_ID_PATTERN.test(account.accountId)
		? account.accountId
		: undefined;
}

/**
 * The site account a Steam ID is linked to, as the text every collection
 * keyed by account uses, or null. The account row itself mostly holds an
 * ObjectId (`storedUserIds`), and that finds nothing in those collections.
 */
export async function findUserOfSteamId(
	db: Db,
	steamId: string
): Promise<string | null> {
	const account = await db
		.collection<StoredAccount>("account")
		.findOne({ accountId: steamId, providerId: "steam" });
	return account?.userId ? String(account.userId) : null;
}

/** The Steam ID linked to an account. Email-only accounts have none. */
export const findSteamIdForUser = Effect.fn("findSteamIdForUser")(
	function* (userId: string) {
		const database = yield* Database;
		return yield* database.run((db) => findSteamIdForUserDb(db, userId));
	},
	orDefault((): string | undefined => undefined)
);

/**
 * Which of these Steam IDs belong to a site account with the `admin` role,
 * as everywhere else on the API (admin-access.ts requireAdmin).
 */
export async function adminSteamIds(
	db: Db,
	steamIds: readonly string[]
): Promise<Set<string>> {
	const admins = new Set<string>();
	if (steamIds.length === 0) {
		return admins;
	}
	const accounts = await db
		.collection<StoredAccount>("account")
		.find({ accountId: { $in: [...steamIds] }, providerId: "steam" })
		.limit(steamIds.length * 2)
		.toArray();
	const steamIdOfUser = new Map<string, string>();
	for (const account of accounts) {
		if (account.userId && typeof account.accountId === "string") {
			steamIdOfUser.set(String(account.userId), account.accountId);
		}
	}
	if (steamIdOfUser.size === 0) {
		return admins;
	}
	const users = await db
		.collection<{ _id: string | ObjectId; role?: unknown }>("user")
		.find({
			_id: { $in: [...steamIdOfUser.keys()].flatMap(storedUserIds) },
			role: "admin",
		})
		.limit(steamIdOfUser.size)
		.toArray();
	for (const user of users) {
		const steamId = steamIdOfUser.get(String(user._id));
		if (steamId) {
			admins.add(steamId);
		}
	}
	return admins;
}

/** What a list shows of a site account. */
export interface AccountPerson {
	image: string | null;
	/** Null for an account with no name. */
	name: string | null;
}

/**
 * The name and picture of the site accounts these Steam IDs belong to. A
 * Steam ID without an account is not in the answer.
 */
export async function accountPeople(
	db: Db,
	steamIds: readonly string[]
): Promise<Map<string, AccountPerson>> {
	const people = new Map<string, AccountPerson>();
	if (steamIds.length === 0) {
		return people;
	}
	const accounts = await db
		.collection<StoredAccount>("account")
		.find({ accountId: { $in: [...steamIds] }, providerId: "steam" })
		.limit(steamIds.length * 2)
		.toArray();
	const steamIdOfUser = new Map(
		accounts.flatMap(({ accountId, userId }): [string, string][] =>
			userId && typeof accountId === "string"
				? [[String(userId), accountId]]
				: []
		)
	);
	const users = await db
		.collection<{ _id: string | ObjectId; image?: unknown; name?: unknown }>(
			"user"
		)
		.find({ _id: { $in: [...steamIdOfUser.keys()].flatMap(storedUserIds) } })
		.limit(steamIdOfUser.size + 1)
		.toArray();
	for (const user of users) {
		const steamId = steamIdOfUser.get(String(user._id));
		if (steamId) {
			people.set(steamId, {
				image: steamAvatar(user.image),
				name:
					typeof user.name === "string" && user.name.trim() !== ""
						? user.name
						: null,
			});
		}
	}
	return people;
}

/**
 * The name of the site account a Steam ID is linked to, or null when no
 * account has it (a merc who only ever played) or the account has no name.
 */
export async function findAccountNameOfSteamId(
	db: Db,
	steamId: string
): Promise<string | null> {
	const account = await db
		.collection<StoredAccount>("account")
		.findOne({ accountId: steamId, providerId: "steam" });
	if (!account?.userId) {
		return null;
	}
	const user = await db
		.collection<{ _id: string | ObjectId; name?: unknown }>("user")
		.findOne({ _id: { $in: storedUserIds(String(account.userId)) } });
	return typeof user?.name === "string" && user.name.trim() !== ""
		? user.name
		: null;
}
