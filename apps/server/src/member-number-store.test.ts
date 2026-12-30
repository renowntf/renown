import { describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import {
	giveMemberNumbers,
	isPlayerSteamId,
	MEMBER_NUMBERS,
	readMemberNumber,
} from "./member-number-store";

// Example data only: the accounts, Steam IDs and dates below are made up.
//
// This small database refuses a second row with the same `_id` or number, as
// MongoDB does with its unique index, and lets other work run between any two
// calls. The same rules run on a real MongoDB in member-number-mongo.test.ts.

type Row = Record<string, unknown>;

/** Account number 0, where the individual Steam IDs start: nobody's. */
const NO_ACCOUNT = BigInt("0x0110000100000000").toString();
const NOW = new Date("2026-12-01T12:00:00.000Z");

class DuplicateKey extends Error {
	readonly code = 11_000;
}

function inList(value: unknown, wanted: unknown): boolean {
	const list = (wanted as { $in?: unknown[] } | null)?.$in;
	return list
		? list.some((entry) => String(entry) === String(value))
		: value === wanted;
}

function makeDb() {
	const tables = new Map<string, Row[]>();
	const writes = new Set<string>();
	let unique = false;
	let indexFails = false;
	const rowsOf = (name: string): Row[] => {
		const rows = tables.get(name) ?? [];
		tables.set(name, rows);
		return rows;
	};
	// Somebody else's turn, for a random while.
	const pause = async () => {
		for (let turn = Math.floor(Math.random() * 4); turn >= 0; turn -= 1) {
			await Promise.resolve();
		}
	};
	const cursor = (rows: Row[]) => ({
		limit: (count: number) => cursor(rows.slice(0, count)),
		sort: (by: Record<string, number>) => {
			const [key = "", way = 1] = Object.entries(by)[0] ?? [];
			return cursor(
				[...rows].sort((a, b) => (Number(a[key]) - Number(b[key])) * way)
			);
		},
		toArray: async () => {
			await pause();
			return rows.map((row) => ({ ...row }));
		},
	});
	const find = (name: string, filter: Row) =>
		rowsOf(name).filter((row) =>
			Object.entries(filter).every(([key, wanted]) => inList(row[key], wanted))
		);
	const db = {
		collection: (name: string) => ({
			countDocuments: async (filter: Row) => find(name, filter).length,
			createIndex: async () => {
				await pause();
				if (indexFails) {
					throw new Error("no index");
				}
				unique = true;
				return "number_1";
			},
			find: (filter: Row) => cursor(find(name, filter)),
			findOne: async (filter: Row) => {
				await pause();
				return find(name, filter)[0] ?? null;
			},
			insertOne: async (row: Row) => {
				await pause();
				writes.add(name);
				const taken = rowsOf(name).some(
					(other) =>
						other._id === row._id || (unique && other.number === row.number)
				);
				if (taken) {
					throw new DuplicateKey("E11000 duplicate key");
				}
				rowsOf(name).push({ ...row });
			},
		}),
	} as unknown as Db;
	return {
		db,
		failIndex: () => {
			indexFails = true;
		},
		numbers: () =>
			[...rowsOf(MEMBER_NUMBERS)]
				.sort((a, b) => Number(a.number) - Number(b.number))
				.map((row) => `${row.number} ${row._id}`),
		remove: (userId: string) => {
			tables.set(
				"user",
				rowsOf("user").filter((row) => row._id !== userId)
			);
			tables.set(
				"account",
				rowsOf("account").filter((row) => row.userId !== userId)
			);
		},
		signUp: (
			userId: string,
			createdAt: Date | null,
			steam: string | null = steamIdOf(userId),
			providerId = "steam"
		) => {
			rowsOf("user").push({ _id: userId, createdAt, name: userId });
			if (steam) {
				rowsOf("account").push({ accountId: steam, providerId, userId });
			}
		},
		writes,
	};
}

/** `merc-7` has the Steam ID ending in 7. */
function steamIdOf(userId: string): string {
	return `7656119800000${(userId.split("-")[1] ?? "0").padStart(4, "0")}`;
}

function day(n: number): Date {
	return new Date(Date.UTC(2026, 8, n));
}

describe("Renown numbers", () => {
	test("follow the first sign-in, ties by account ID", async () => {
		const world = makeDb();
		world.signUp("merc-3", day(9));
		world.signUp("merc-2", day(2));
		world.signUp("merc-5", day(4));
		world.signUp("merc-4", day(4));
		expect(await giveMemberNumbers(world.db, NOW)).toBe(4);
		expect(world.numbers()).toEqual([
			"1 merc-2",
			"2 merc-4",
			"3 merc-5",
			"4 merc-3",
		]);
	});

	test("a second round changes nothing and no account is written", async () => {
		const world = makeDb();
		world.signUp("merc-1", day(1));
		world.signUp("merc-2", day(2));
		await giveMemberNumbers(world.db, NOW);
		const before = world.numbers();
		expect(await giveMemberNumbers(world.db, NOW)).toBe(0);
		expect(world.numbers()).toEqual(before);
		// Somebody who is new to Steam later never pushes a number up.
		world.signUp("merc-9", day(0));
		await giveMemberNumbers(world.db, NOW);
		expect(world.numbers()).toEqual([...before, "3 merc-9"]);
		expect([...world.writes]).toEqual([MEMBER_NUMBERS]);
	});

	test("rounds at the same moment give each number once, in order", async () => {
		for (let round = 0; round < 25; round += 1) {
			const world = makeDb();
			for (let n = 1; n <= 12; n += 1) {
				world.signUp(`merc-${n}`, day(n));
			}
			const given = await Promise.all(
				Array.from({ length: 6 }, () => giveMemberNumbers(world.db, NOW))
			);
			expect(given.reduce((sum, count) => sum + count, 0)).toBe(12);
			expect(world.numbers()).toEqual(
				Array.from({ length: 12 }, (_, n) => `${n + 1} merc-${n + 1}`)
			);
		}
	});

	test("the number of a deleted account is never given again", async () => {
		const world = makeDb();
		world.signUp("merc-1", day(1));
		world.signUp("merc-2", day(2));
		await giveMemberNumbers(world.db, NOW);
		world.remove("merc-2");
		// The same person comes back with a new account.
		world.signUp("merc-22", day(20), steamIdOf("merc-2"));
		await giveMemberNumbers(world.db, NOW);
		expect(world.numbers()).toEqual(["1 merc-1", "2 merc-2", "3 merc-22"]);
		const back = await readMemberNumber(
			world.db,
			{ steamId: steamIdOf("merc-2"), userId: "merc-22" },
			NOW
		);
		expect(back?.row.number).toBe(3);
		expect(back?.total).toBe(3);
	});

	test("seeds, bots, the developer and email-only accounts get none", async () => {
		const world = makeDb();
		world.signUp("dev-1", day(1), NO_ACCOUNT);
		world.signUp("bot-1", day(1), "BOT");
		world.signUp("seed-1", day(1), "12345678901234567");
		world.signUp("mail-1", day(1), null);
		world.signUp("mail-2", day(1), steamIdOf("mail-2"), "credential");
		world.signUp("lost-1", null);
		world.signUp("merc-1", day(5));
		await giveMemberNumbers(world.db, NOW);
		expect(world.numbers()).toEqual(["1 merc-1"]);
		expect(
			await readMemberNumber(
				world.db,
				{ steamId: NO_ACCOUNT, userId: "dev-1" },
				NOW
			)
		).toBeNull();
	});

	test("without the unique index nobody gets a number", async () => {
		const world = makeDb();
		world.signUp("merc-1", day(1));
		world.failIndex();
		await expect(giveMemberNumbers(world.db, NOW)).rejects.toThrow("no index");
		expect(world.numbers()).toEqual([]);
	});

	test("a new player's card waits for everybody before them", async () => {
		const world = makeDb();
		world.signUp("merc-1", day(1));
		world.signUp("merc-2", day(2));
		world.signUp("merc-3", day(3));
		const card = await readMemberNumber(
			world.db,
			{ steamId: steamIdOf("merc-3"), userId: "merc-3" },
			NOW
		);
		expect(card?.row.number).toBe(3);
		expect(card?.row.firstSignInAt).toEqual(day(3));
		expect(card?.total).toBe(3);
	});

	test("a player's Steam ID is an individual account", () => {
		expect(isPlayerSteamId("76561198000000001")).toBe(true);
		for (const other of [
			NO_ACCOUNT,
			"76561202255233024",
			"7656119800000001",
			"[U:1:1]",
			null,
			76_561_198,
		]) {
			expect(isPlayerSteamId(other)).toBe(false);
		}
	});
});
