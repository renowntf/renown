// What the API of a signed-in check wrote into its empty database, for a
// check that has to know the API did its part before it says that a browser
// showed nothing. Only a MongoDB on this machine (dev-steam-guard.ts).

import { createRequire } from "node:module";

import { devSteamRefusal } from "../dev-steam-guard";

const fromAuth = createRequire(
	new URL("../../packages/auth/package.json", import.meta.url)
);
const { MongoClient } = fromAuth("mongodb") as typeof import("mongodb");

export interface Records {
	/** How many browsers of this merc the API sends to. */
	browsers: (userId: string) => Promise<number>;
	close: () => Promise<void>;
	/** How many "joined your party" lines this merc's bell has. */
	joins: (steamId: string) => Promise<number>;
}

export async function openRecords(): Promise<Records> {
	const address = process.env.DATABASE_URL ?? "";
	const refusal = devSteamRefusal({
		DATABASE_URL: address,
		RENOWN_DEV_STEAM: "1",
	});
	if (refusal) {
		throw new Error(refusal);
	}
	const mongo = await new MongoClient(address).connect();
	const db = mongo.db();
	return {
		browsers: (userId) =>
			db.collection("renown_push_subscriptions").countDocuments({ userId }),
		close: () => mongo.close(),
		joins: (steamId) =>
			db
				.collection("renown_notifications")
				.countDocuments({ kind: "party_joined", steamId }),
	};
}
