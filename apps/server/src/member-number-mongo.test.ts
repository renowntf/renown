import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { type Db, MongoClient, ObjectId } from "mongodb";

// The Renown numbers on a real MongoDB: the unique index and the ObjectId
// account IDs Better Auth makes. Runs when TEST_MONGO_URL is set; the rules
// themselves are in member-number-store.test.ts.
// Example data only: the accounts are made up.

const MONGO_URL = process.env.TEST_MONGO_URL;
let client: MongoClient | null = null;
let db: Db;

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => db.collection(name) },
	disconnectDatabase: async () => undefined,
}));
const { giveMemberNumbers, MEMBER_NUMBERS } = await import(
	"./member-number-store"
);

beforeAll(async () => {
	if (!MONGO_URL) {
		return;
	}
	client = new MongoClient(MONGO_URL);
	await client.connect();
	db = client.db(`renown_numbers_test_${randomBytes(6).toString("hex")}`);
});

afterAll(async () => {
	if (client) {
		await db.dropDatabase();
		await client.close();
	}
});

describe.skipIf(!MONGO_URL)("Renown numbers on MongoDB", () => {
	test("eight rounds at once number 60 accounts once each, in order", async () => {
		const users = Array.from({ length: 60 }, (_, n) => ({
			_id: new ObjectId(),
			// Every two share a moment: the account ID settles it.
			createdAt: new Date(Date.UTC(2026, 8, 1, Math.floor(n / 2))),
			name: `Example ${n}`,
		}));
		await db.collection("user").insertMany(users);
		await db.collection("account").insertMany(
			users.map((user, n) => ({
				accountId: `7656119800000${String(n + 1).padStart(4, "0")}`,
				providerId: "steam",
				userId: user._id,
			}))
		);
		const now = new Date();
		const given = await Promise.all(
			Array.from({ length: 8 }, () => giveMemberNumbers(db, now))
		);
		expect(given.reduce((sum, count) => sum + count, 0)).toBe(60);
		const rows = await db
			.collection<{ _id: string; number: number }>(MEMBER_NUMBERS)
			.find({})
			.sort({ number: 1 })
			.toArray();
		expect(rows.map((row) => row.number)).toEqual(
			Array.from({ length: 60 }, (_, n) => n + 1)
		);
		expect(rows.map((row) => row._id)).toEqual(
			users.map((user) => String(user._id))
		);
		expect(await giveMemberNumbers(db, now)).toBe(0);
		expect(await db.collection("user").countDocuments({})).toBe(60);
	});
});
