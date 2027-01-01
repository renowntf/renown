import { beforeEach, expect, mock, test } from "bun:test";
import type { Db } from "mongodb";

import {
	createFakeMongoClient,
	type FakeMongoCollection,
} from "./test-helpers/fake-mongo";

// A join that stopped half way is run again: it must end as if it never
// stopped (account-data.ts).

const database = createFakeMongoClient();
mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
const { joinAccountData } = await import("./account-data");
const db = database as unknown as Db;
const NOW = new Date("2026-12-10T00:00:00.000Z");
const EARLY = new Date("2026-11-01T00:00:00.000Z");
const ENLISTMENTS = "renown_enlistments";
const join = {
	fromUserId: "email-account",
	intoUserId: "steam-account",
	steamId: "76561198000000001",
};

function enlistment(_id: string, fields: Record<string, unknown>) {
	return {
		_id,
		callUpCode: null,
		email: null,
		enlistedAt: EARLY,
		name: "Recruit",
		number: 9,
		referredBy: null,
		region: null,
		steamId: null,
		updatedAt: EARLY,
		...fields,
	};
}

/** An email account whose call-up link is shared, and the Steam account. */
function seedCallUp() {
	database.seed(ENLISTMENTS, [
		enlistment(join.fromUserId, {
			callUpCode: "ABC123",
			callUpHandle: "recruit",
			number: 3,
		}),
		enlistment(join.intoUserId, { steamId: join.steamId }),
		enlistment("a-recruit", { number: 12, referredBy: join.fromUserId }),
	]);
}

type Update = Parameters<FakeMongoCollection["updateOne"]>[1];

/** The fake database, with `check` run before every write to it. */
function checked(check: (update?: Update) => void): Db {
	const collection = (name: string): FakeMongoCollection => {
		const real = database.collection(name);
		return {
			...real,
			deleteOne: async (filter) => {
				check();
				return await real.deleteOne(filter);
			},
			replaceOne: async (filter, replacement, options) => {
				check();
				return await real.replaceOne(filter, replacement, options);
			},
			updateOne: async (filter, update, options) => {
				check(update);
				return await real.updateOne(filter, update, options);
			},
		};
	};
	return { collection } as unknown as Db;
}

/** A database that fails at the write after this many. */
function stopsAfter(writes: number): Db {
	let left = writes;
	return checked(() => {
		if (left === 0) {
			throw new Error("The database stopped");
		}
		left--;
	});
}

beforeEach(() => {
	database.clear();
});

test("a join that stops at any write keeps the call-up link when it runs again", async () => {
	seedCallUp();
	await joinAccountData(db, join, NOW);
	const whole = structuredClone(database.documents(ENLISTMENTS));
	expect(whole.find((doc) => doc._id === join.intoUserId)).toMatchObject({
		callUpCode: "ABC123",
		callUpHandle: "recruit",
		number: 3,
	});

	let stopped = true;
	let stops = 0;
	while (stopped) {
		seedCallUp();
		stopped = await joinAccountData(stopsAfter(stops), join, NOW).then(
			() => false,
			() => true
		);
		await joinAccountData(db, join, NOW);
		expect(database.documents(ENLISTMENTS)).toEqual(whole);
		stops++;
	}
	expect(stops).toBeGreaterThan(5);
});

test("a call-up name another merc took in between does not block the join", async () => {
	seedCallUp();
	const taken = checked((update) => {
		const fields = update?.$set as Record<string, unknown> | undefined;
		if (fields?.callUpHandle === "recruit") {
			throw Object.assign(new Error("Duplicate key"), { code: 11_000 });
		}
	});

	await joinAccountData(taken, join, NOW);

	const list = database.documents(ENLISTMENTS);
	expect(list.map((doc) => doc._id)).toEqual([join.intoUserId, "a-recruit"]);
	expect(list[0]).toMatchObject({ callUpCode: "ABC123", callUpHandle: null });
});
