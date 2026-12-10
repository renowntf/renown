import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { type Db, MongoClient } from "mongodb";

// The link store on a real MongoDB: a code is taken once even when many
// confirms race, and a Steam account stays linked to one Discord user. The
// route tests run on the fake database; this file needs a real one and runs
// when TEST_MONGO_URL is set (the build pool's --mongo job sets it).
// Example data only: the ids and names are made up.

const MONGO_URL = process.env.TEST_MONGO_URL;
let client: MongoClient | null = null;
let db: Db;

// The store's module loads `@renown/db`, which needs the server env: the
// store is handed this file's database instead, so nothing else loads.
mock.module("@renown/db", () => ({
	client: { collection: (name: string) => db.collection(name) },
	disconnectDatabase: async () => undefined,
}));
const {
	DISCORD_LINKS,
	discordLinkOfSteamId,
	readLinkCode,
	saveDiscordLink,
	saveLinkCode,
	takeLinkCode,
} = await import("./discord/link-store");

beforeAll(async () => {
	if (!MONGO_URL) {
		return;
	}
	client = new MongoClient(MONGO_URL);
	await client.connect();
	db = client.db(`renown_discord_test_${randomBytes(6).toString("hex")}`);
	await db
		.collection(DISCORD_LINKS)
		.createIndex({ steamId: 1 }, { unique: true });
});

afterAll(async () => {
	if (client) {
		await db.dropDatabase();
		await client.close();
	}
});

const ADA = { id: "200000000000000001", name: "Ada on Discord" };
const CID = { id: "200000000000000003", name: "Cid on Discord" };

function sid(n: number): string {
	return `7656119800000${String(n).padStart(4, "0")}`;
}

describe.skipIf(!MONGO_URL)("Discord link store on MongoDB", () => {
	test("25 confirms of one code at once: exactly one takes it", async () => {
		const now = Date.now();
		await saveLinkCode(db, "code-race", ADA, now);
		const taken = await Promise.all(
			Array.from({ length: 25 }, (_, n) =>
				takeLinkCode(db, "code-race", sid(n + 1), now)
			)
		);
		const winners = taken.filter((code) => code !== null);
		expect(winners).toHaveLength(1);
		expect(winners[0]?.discordUserId).toBe(ADA.id);
		expect(await readLinkCode(db, "code-race", now)).toEqual({ kind: "gone" });
	});

	test("an ended code is not taken; a newer /link drops the open one", async () => {
		const now = Date.now();
		await saveLinkCode(db, "code-old", CID, now - 11 * 60_000);
		expect(await takeLinkCode(db, "code-old", sid(30), now)).toBeNull();
		await saveLinkCode(db, "code-first", CID, now);
		await saveLinkCode(db, "code-second", CID, now);
		expect(await takeLinkCode(db, "code-first", sid(30), now)).toBeNull();
		expect(await takeLinkCode(db, "code-second", sid(30), now)).not.toBeNull();
	});

	test("a Steam account linked again moves to the new Discord user", async () => {
		const now = Date.now();
		await saveDiscordLink(
			db,
			{ discordName: ADA.name, discordUserId: ADA.id },
			sid(40),
			now
		);
		await saveDiscordLink(
			db,
			{ discordName: CID.name, discordUserId: CID.id },
			sid(40),
			now
		);
		expect((await discordLinkOfSteamId(db, sid(40)))?._id).toBe(CID.id);
		expect(
			await db.collection(DISCORD_LINKS).countDocuments({ steamId: sid(40) })
		).toBe(1);
	});
});
