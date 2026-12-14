import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { type Db, MongoClient } from "mongodb";

// The link store on a real MongoDB: one Steam account keeps a code even when
// many press Link at once, a code links once even when many confirms race,
// and a Steam account stays linked to one Discord user. The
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
	askLinkCode,
	confirmLinkCode,
	DISCORD_LINKS,
	discordLinkOfSteamId,
	dropLinkCode,
	linkedSteamIdOf,
	openLinkCodeOf,
	readLinkCode,
	saveDiscordLink,
	saveLinkCode,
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

const ADA = { handle: "ada", id: "200000000000000001", name: "Ada on Discord" };
const CID = { handle: null, id: "200000000000000003", name: "Cid on Discord" };
const DEE = { handle: "dee", id: "200000000000000004", name: "Dee on Discord" };

function sid(n: number): string {
	return `7656119800000${String(n).padStart(4, "0")}`;
}

describe.skipIf(!MONGO_URL)("Discord link store on MongoDB", () => {
	test("25 Steam accounts press Link on one code at once: exactly one keeps it", async () => {
		const now = Date.now();
		await saveLinkCode(db, "code-ask-race", ADA, now);
		const asks = await Promise.all(
			Array.from({ length: 25 }, (_, n) =>
				askLinkCode(
					db,
					"code-ask-race",
					{ name: `Example ${n + 1}`, steamId: sid(n + 1) },
					now
				)
			)
		);
		const kept = asks.filter((ask) => ask.kind === "asked");
		expect(kept).toHaveLength(1);
		expect(asks.filter((ask) => ask.kind === "taken")).toHaveLength(24);
		const open = await openLinkCodeOf(db, ADA.id, now);
		expect(kept[0]).toMatchObject({ code: { askedBy: open?.askedBy } });
		// Nothing is linked by asking.
		expect(await linkedSteamIdOf(db, ADA.id)).toBeNull();
		// The same account may ask again; no other account's yes is taken.
		const winner = String(open?.askedBy);
		expect(
			await askLinkCode(
				db,
				"code-ask-race",
				{ name: "Example again", steamId: winner },
				now
			)
		).toMatchObject({ kind: "asked" });
		const other = winner === sid(1) ? sid(2) : sid(1);
		expect(await confirmLinkCode(db, ADA.id, other, now)).toBeNull();
		expect(await linkedSteamIdOf(db, ADA.id)).toBeNull();
	});

	test("25 confirms of one code at once: exactly one takes it, and it links once", async () => {
		const now = Date.now();
		await saveLinkCode(db, "code-race", DEE, now);
		// Before anyone pressed Link, and by another Discord user: nothing.
		expect(await confirmLinkCode(db, DEE.id, sid(60), now)).toBeNull();
		await askLinkCode(
			db,
			"code-race",
			{ name: "Example 60", steamId: sid(60) },
			now
		);
		expect(await confirmLinkCode(db, CID.id, sid(60), now)).toBeNull();
		const taken = await Promise.all(
			Array.from({ length: 25 }, () =>
				confirmLinkCode(db, DEE.id, sid(60), now)
			)
		);
		const winners = taken.filter((code) => code !== null);
		expect(winners).toHaveLength(1);
		expect(winners[0]?.discordUserId).toBe(DEE.id);
		expect(await readLinkCode(db, "code-race", now)).toEqual({ kind: "gone" });
		expect(await openLinkCodeOf(db, DEE.id, now)).toBeNull();
		expect(await discordLinkOfSteamId(db, sid(60))).toMatchObject({
			_id: DEE.id,
			discordHandle: "dee",
			discordName: DEE.name,
		});
	});

	test("an ended code takes no ask and no confirm; a newer /link or a no drops the open one", async () => {
		const now = Date.now();
		const asker = { name: "Example 30", steamId: sid(30) };
		await saveLinkCode(db, "code-old", CID, now - 11 * 60_000);
		expect(await askLinkCode(db, "code-old", asker, now)).toEqual({
			kind: "gone",
		});
		expect(await openLinkCodeOf(db, CID.id, now)).toBeNull();
		await saveLinkCode(db, "code-first", CID, now);
		await saveLinkCode(db, "code-second", CID, now);
		expect(await askLinkCode(db, "code-first", asker, now)).toEqual({
			kind: "gone",
		});
		expect(await askLinkCode(db, "code-second", asker, now)).toMatchObject({
			kind: "asked",
		});
		// Asked, then ended before the yes.
		expect(
			await confirmLinkCode(db, CID.id, sid(30), now + 11 * 60_000)
		).toBeNull();
		await dropLinkCode(db, CID.id);
		expect(await confirmLinkCode(db, CID.id, sid(30), now)).toBeNull();
		expect(await linkedSteamIdOf(db, CID.id)).toBeNull();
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
