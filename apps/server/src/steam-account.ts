import { Effect } from "effect";

import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

// The Steam account Better Auth linked to a site account.

const STEAM_ID_PATTERN = /^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/;

type StoredAccount = {
	accountId?: string;
	providerId?: string;
	userId?: string;
};

/** The Steam ID linked to an account. Email-only accounts have none. */
export const findSteamIdForUser = Effect.fn("findSteamIdForUser")(
	function* (userId: string) {
		const database = yield* Database;
		const account = yield* database.run((db) =>
			db
				.collection<StoredAccount>("account")
				.findOne({ providerId: "steam", userId })
		);
		return account?.providerId === "steam" &&
			typeof account.accountId === "string" &&
			STEAM_ID_PATTERN.test(account.accountId)
			? account.accountId
			: undefined;
	},
	orDefault((): string | undefined => undefined)
);
