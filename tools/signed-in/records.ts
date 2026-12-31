// What the API of a signed-in check wrote into its empty database, for a
// check that has to know the API did its part before it says that a browser
// showed nothing. It also gives a made-up merc what only time or the owner
// gives: an older account, the role of an admin. Only a MongoDB on this
// machine (dev-steam-guard.ts).

import { createRequire } from "node:module";

import { readBackpackAnswer } from "../../apps/server/src/steam-backpack";
import { devSteamRefusal } from "../dev-steam-guard";

const fromAuth = createRequire(
	new URL("../../packages/auth/package.json", import.meta.url)
);
const { MongoClient, ObjectId } = fromAuth(
	"mongodb"
) as typeof import("mongodb");

const DAY_MS = 86_400_000;

export interface Records {
	/** Makes this merc an admin, as the owner's Team page does. */
	admin: (userId: string) => Promise<void>;
	/** Keeps a TF2 backpack for this merc, as a read of Steam does
	 * (steam-loadout-cache.ts): it has these TF2 items, none equipped. */
	backpack: (steamId: string, defindexes: number[]) => Promise<void>;
	/** How many browsers of this merc the API sends to. */
	browsers: (userId: string) => Promise<number>;
	close: () => Promise<void>;
	/** How many "joined your party" lines this merc's bell has. */
	joins: (steamId: string) => Promise<number>;
	/** Makes this merc's account this many days old. */
	older: (userId: string, days: number) => Promise<void>;
	/** Puts Australium bars in this merc's wallet; makes it as the API does
	 * (bar-store.ts) when the merc never earned one. */
	pay: (steamId: string, bars: number) => Promise<void>;
	/** This merc's wallet: the bars, and the ids of what they own. */
	wallet: (steamId: string) => Promise<{ bars: number; owned: string[] }>;
}

interface Wallet {
	_id: string;
	bars: number;
	createdAt: Date;
	creditCount: number;
	credited: string[];
	equipped: Record<string, string>;
	owned: string[];
	updatedAt: Date;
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
	const change = async (userId: string, fields: Record<string, unknown>) => {
		const { matchedCount } = await db
			.collection("user")
			.updateOne({ _id: new ObjectId(userId) }, { $set: fields });
		if (matchedCount !== 1) {
			throw new Error(`No account ${userId}`);
		}
	};
	const wallets = db.collection<Wallet>("renown_cosmetics");
	return {
		admin: (userId) => change(userId, { role: "admin" }),
		async backpack(steamId, defindexes) {
			const items = defindexes.map((defindex) => ({ defindex }));
			const read = readBackpackAnswer(
				{ result: { items, status: 1 } },
				Date.now()
			);
			if (read.kind !== "public") {
				throw new Error(`The backpack reads as ${read.kind}`);
			}
			await db.collection<{ _id: string }>("renown_tf_loadouts").updateOne(
				{ _id: steamId },
				{
					$set: {
						steam: {
							classes: read.loadout.classes,
							private: false,
							readAt: new Date(),
							taunts: read.taunts,
						},
					},
				},
				{ upsert: true }
			);
		},
		browsers: (userId) =>
			db.collection("renown_push_subscriptions").countDocuments({ userId }),
		close: () => mongo.close(),
		joins: (steamId) =>
			db
				.collection("renown_notifications")
				.countDocuments({ kind: "party_joined", steamId }),
		older: (userId, days) =>
			change(userId, { createdAt: new Date(Date.now() - days * DAY_MS) }),
		async pay(steamId, bars) {
			const now = new Date();
			await wallets.updateOne(
				{ _id: steamId },
				{
					$inc: { bars },
					$setOnInsert: {
						createdAt: now,
						creditCount: 0,
						credited: [],
						equipped: {},
						owned: [],
						updatedAt: now,
					},
				},
				{ upsert: true }
			);
		},
		async wallet(steamId) {
			const found = await wallets.findOne({ _id: steamId });
			return { bars: found?.bars ?? 0, owned: found?.owned ?? [] };
		},
	};
}
