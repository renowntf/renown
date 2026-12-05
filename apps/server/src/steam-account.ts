import { Effect } from "effect";
import { type Db, ObjectId } from "mongodb";

import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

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

/** The Steam ID linked to an account. Email-only accounts have none. */
export const findSteamIdForUser = Effect.fn("findSteamIdForUser")(
	function* (userId: string) {
		const database = yield* Database;
		const account = yield* database.run((db) =>
			db
				.collection<StoredAccount>("account")
				.findOne({
					providerId: "steam",
					userId: { $in: storedUserIds(userId) },
				})
		);
		return account?.providerId === "steam" &&
			typeof account.accountId === "string" &&
			STEAM_ID_PATTERN.test(account.accountId)
			? account.accountId
			: undefined;
	},
	orDefault((): string | undefined => undefined)
);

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
