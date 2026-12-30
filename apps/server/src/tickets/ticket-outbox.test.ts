import { beforeEach, describe, expect, test } from "bun:test";

import type { Db } from "mongodb";

import { createFakeMongoClient } from "../test-helpers/fake-mongo";
import {
	ackNotices,
	enqueueTicketNotice,
	pullNotices,
	TICKET_OUTBOX,
} from "./ticket-outbox";

// The notices for the bots when a bot or its answer goes missing. Example
// data only.

const database = createFakeMongoClient();
const db = database as unknown as Db;
const START = Date.parse("2026-11-20T12:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const notice = (id: string, at = START) => ({
	at: new Date(at),
	channel: "discord" as const,
	id,
	link: "https://renown.example/account/tickets/1001",
	text: "Fixed, thanks.",
	ticket: 1001,
	to: "300000000000000001",
});

const stored = () => database.documents(TICKET_OUTBOX)[0];

/** When a bot that asks every minute and never answers gets the notice. */
async function handedAt(until: number): Promise<number[]> {
	const minutes: number[] = [];
	for (let now = START; now <= until; now += MINUTE) {
		if ((await pullNotices(db, "discord", now)).length > 0) {
			minutes.push((now - START) / MINUTE);
		}
	}
	return minutes;
}

beforeEach(async () => {
	database.clear();
	await enqueueTicketNotice(db, notice("n1"));
});

describe("a notice the bot never answers for", () => {
	test("comes back after longer and longer waits, for a day", async () => {
		const minutes = await handedAt(START + 23 * HOUR);
		expect(minutes.slice(0, 8)).toEqual([0, 2, 6, 14, 30, 62, 122, 182]);
		expect(minutes.at(-1)).toBeGreaterThan(22 * 60);
		expect(stored()?.failedAt).toBeNull();
	});

	test("is given up after that day", async () => {
		await handedAt(START + 26 * HOUR);
		expect(stored()?.failedAt).toBeInstanceOf(Date);
		expect(await pullNotices(db, "discord", START + 48 * HOUR)).toEqual([]);
	});

	test("is still tried after a bot that was off for days", async () => {
		await pullNotices(db, "discord", START);
		const later = await pullNotices(db, "discord", START + 72 * HOUR);
		expect(later.map((one) => one.id)).toEqual(["n1"]);
	});

	test("says that it was handed out before, and when it was written", async () => {
		const [first] = await pullNotices(db, "discord", START);
		expect(first).toMatchObject({
			again: false,
			at: "2026-11-20T12:00:00.000Z",
		});
		const [second] = await pullNotices(db, "discord", START + 2 * MINUTE);
		expect(second?.again).toBe(true);
	});

	test("says so too when the API before this change handed it out", async () => {
		await database
			.collection(TICKET_OUTBOX)
			.updateOne({ _id: "n1" }, { $set: { attempts: 1 } });
		const [handed] = await pullNotices(db, "discord", START);
		expect(handed?.again).toBe(true);
	});

	test("does not hold up newer ones", async () => {
		for (let index = 0; index < 60; index++) {
			await enqueueTicketNotice(db, notice(`old-${index}`));
		}
		for (let pull = 0; pull < 4; pull++) {
			await pullNotices(db, "discord", START);
		}
		await enqueueTicketNotice(db, notice("new", START + MINUTE));
		const handed = await pullNotices(db, "discord", START + MINUTE);
		expect(handed.map((one) => one.id)).toEqual(["new"]);
	});
});

test("two pulls at once hand a notice to one bot", async () => {
	const pulls = await Promise.all([
		pullNotices(db, "discord", START),
		pullNotices(db, "discord", START),
	]);
	expect(pulls.flat()).toHaveLength(1);
});

test("a notice that went out never comes back", async () => {
	await pullNotices(db, "discord", START);
	const ack = { delivered: ["n1"], failed: [] };
	expect(await ackNotices(db, "discord", ack, START + MINUTE)).toBe(1);
	expect(await handedAt(START + 2 * HOUR)).toEqual([]);
});
