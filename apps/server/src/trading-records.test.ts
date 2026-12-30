import { describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import {
	ada,
	admin,
	ben,
	cal,
	database,
	mod,
	type TestMerc,
} from "./chat-routes-harness";
import {
	acceptOffer,
	AFTER,
	bars,
	BEFORE,
	both,
	closeOffer,
	createOffer,
	db,
	dealDone,
	dealOffered,
	draft,
	driveTrade,
	expectTidy,
	FRAME,
	HAT,
	holdings,
	isRefusal,
	item,
	later,
	now,
	offered,
	refused,
	seedDeal,
	tradeRow,
	useTrades,
	walletOf,
} from "./test-helpers/trade-kit";

const { withStep } = await import("./trading/step-marks");
const { takeSide } = await import("./trading/swap-steps");
const { safeCollection } = await import("./trading/safe-db");
const { alertStuckTrades, stuckTrades } = await import(
	"./trading/stuck-trades"
);
const { clearOldWords, removeTradeRecords, tradeRecordsOf } = await import(
	"./trading/trade-records"
);
const { tradesOf } = await import("./trading/trade-model");
const { closeReport, reportTrade, tradeReports } = await import(
	"./trading/trade-reports"
);

// What trades leave behind: the marks of their steps, how long records stay,
// and who hears of a trade that does not finish. Example data only.

useTrades();

const DAY = 86_400_000;

/** `count` trades that are over, two marks each. */
const past = (count: number) =>
	Array.from({ length: count }, (_, n) => [
		`o_past${n}:out`,
		`o_past${n}:in`,
	]).flat();

const set = (name: string, merc: TestMerc, fields: Record<string, unknown>) =>
	database.collection(name).updateOne({ _id: merc.steamId }, { $set: fields });

/** Both agreed, and nothing is taken yet. */
async function settling(id: string): Promise<void> {
	await tradesOf(db).updateOne(
		{ _id: id },
		{ $set: { phase: "take", settlingAt: now, status: "settling" } }
	);
}

describe("the marks of a swap", () => {
	test("of a trade that still runs are never dropped", () => {
		let steps = ["o_runs:out", "o_runs:was:example"];
		for (const mark of past(900)) {
			steps = withStep(steps, mark);
		}
		expect(steps.length).toBeLessThanOrEqual(1000);
		expect(steps.slice(0, 2)).toEqual(["o_runs:out", "o_runs:was:example"]);
		expect(steps.slice(-2)).toEqual(["o_past899:out", "o_past899:in"]);
		// Who leaves, leaves whole.
		for (const mark of steps.filter((step) => step.endsWith(":in"))) {
			expect(steps).toContain(mark.replace(":in", ":out"));
		}
	});

	test("a swap is right in a wallet that is full of them", async () => {
		await set("renown_cosmetics", ada, { tradeSteps: past(500) });
		await set("renown_head_backpacks", ben, { tradeSteps: past(500) });
		const { _id } = await dealDone();
		expect(both()).toEqual(AFTER);
		await driveTrade(db, _id, now);
		expect(both()).toEqual(AFTER);
		expect(walletOf(ada).tradeSteps?.length).toBeLessThanOrEqual(1000);
		await expectTidy(_id);
	});

	test("a take that slept takes nothing once the trade moved on", async () => {
		const done = await dealDone();
		for (const merc of [ada, ben]) {
			await set("renown_cosmetics", merc, { tradeSteps: [] });
			await set("renown_head_backpacks", merc, { tradeSteps: [] });
		}
		for (const side of ["a", "b"] as const) {
			const slept = { ...done, phase: "take" as const };
			const problem = await takeSide(db, slept, side, now);
			expect(problem?.code).toBe("busy");
		}
		expect(both()).toEqual(AFTER);
	});
});

describe("an item that comes back from a swap that failed", () => {
	test("is a bought one, as before", async () => {
		const { _id } = await dealOffered();
		await settling(_id);
		// The other side's item is gone by now.
		await set("renown_cosmetics", ben, { owned: [] });
		const over = await driveTrade(db, _id, now);
		expect(over?.status).toBe("failed");
		expect(holdings(ada)).toEqual(BEFORE.ada);
		expect(walletOf(ada).received ?? []).toEqual([]);
		await offered(ada, ben, [item(HAT)], [], "example-again");
	});

	test("is one that came by a trade, as before", async () => {
		await dealDone();
		expect(walletOf(ben).received).toEqual([HAT.id]);
		const on = await offered(ben, cal, [item(HAT)], [bars(10)], "example-on");
		await settling(on._id);
		await set("renown_cosmetics", cal, { bars: 0 });
		const over = await driveTrade(db, on._id, now);
		expect(over?.status).toBe("failed");
		expect(holdings(ben)).toEqual(AFTER.ben);
		expect(walletOf(ben).received).toEqual([HAT.id]);
		await offered(ben, ada, [item(HAT)], [], "example-back");
	});
});

describe("how long records stay", () => {
	const withWords = async (key: string) => {
		const made = await createOffer(
			db,
			ada.steamId,
			{ ...draft(ben, [bars(1)], [], key), message: "An example" },
			now
		);
		if (!made || isRefusal(made)) {
			throw new Error("No offer was made");
		}
		return made._id;
	};

	test("a closed trade and its history end after a year, an open one never", async () => {
		const open = await withWords("example-stays-1");
		const closed = await withWords("example-stays-2");
		await closeOffer(db, ben.steamId, closed, "decline", now);
		const done = await dealDone();
		expect(tradeRow(open).keepUntil).toBeUndefined();
		for (const id of [closed, done._id]) {
			expect(tradeRow(id).keepUntil).toEqual(later(365 * DAY));
			expect(tradeRow(id).wordsUntil).toEqual(later(30 * DAY));
		}
		const history = database.documents("renown_trade_history");
		expect(history).toHaveLength(2);
		for (const row of history) {
			expect(row.keepUntil).toEqual(later(365 * DAY));
		}
	});

	test("what was written goes 30 days after the trade closed", async () => {
		const open = await withWords("example-words-1");
		const closed = await withWords("example-words-2");
		await closeOffer(db, ben.steamId, closed, "decline", now);
		await clearOldWords(db, later(29 * DAY));
		expect(tradeRow(closed).message).toBe("An example");
		await clearOldWords(db, later(30 * DAY));
		expect(tradeRow(closed)).toMatchObject({
			aGives: [bars(1)],
			message: "",
			status: "declined",
		});
		expect(tradeRow(open).message).toBe("An example");
		expect(await clearOldWords(db, later(60 * DAY))).toBe(0);
	});

	test("one merc's records come out whole, without the other's words", async () => {
		await withWords("example-copy-1");
		const done = await dealDone();
		const mine = await tradeRecordsOf(db, ada.steamId);
		expect(mine.trades).toHaveLength(2);
		expect(mine.history.map(({ tradeId }) => tradeId)).toEqual([done._id]);
		expect(JSON.stringify(mine)).toContain("An example");
		expect(JSON.stringify(await tradeRecordsOf(db, ben.steamId))).not.toContain(
			"An example"
		);
	});

	test("one merc's records can go, and the other keeps their own", async () => {
		const open = await withWords("example-gone-1");
		await dealDone();
		expect(refused(await removeTradeRecords(db, ada.steamId))).toContain(
			"still runs"
		);
		await closeOffer(db, ada.steamId, open, "cancel", now);
		expect(await removeTradeRecords(db, ada.steamId)).toBeNull();
		const history = database.documents("renown_trade_history");
		expect(history.map(({ steamId }) => steamId)).toEqual([ben.steamId]);
		expect(history[0]?.partnerName).toBe("A merc");
		const reasons = database
			.documents("renown_bar_ledger")
			.filter((row) => row.steamId === ben.steamId)
			.map((row) => String(row.reason));
		expect(reasons).toContain("Trade with a merc");
		expect(reasons.join()).not.toContain(ada.name);
		expect(tradeRow(open).message).toBe("");
		expect(both()).toEqual(AFTER);
	});
});

describe("the list of reports", () => {
	const wrote = async (key: string) => {
		const made = await createOffer(
			db,
			ada.steamId,
			{ ...draft(ben, [bars(1)], [], key), message: "Example words" },
			now
		);
		if (!made || isRefusal(made)) {
			throw new Error("No offer was made");
		}
		return made._id;
	};
	const report = async (id: string, at: Date) =>
		expect(
			await reportTrade(db, ben.steamId, { id, note: "", reason: "abuse" }, at)
		).toEqual({ ok: true });
	const listed = async () =>
		(await tradeReports(db)).reports.map(({ at, tradeId }) => [tradeId, at]);

	test("has one that opens again at the top, with the new date", async () => {
		const first = await wrote("example-report-1");
		const second = await wrote("example-report-2");
		await report(first, now);
		await report(second, later(60_000));
		const before = [
			[second, later(60_000).toISOString()],
			[first, now.toISOString()],
		];
		expect(await listed()).toEqual(before);
		// Sent again while it is open: it stays where it is.
		await report(first, later(120_000));
		expect(await listed()).toEqual(before);
		const by = { id: admin.id, name: admin.name };
		const id = `${first}:${ben.steamId}`;
		expect(await closeReport(db, id, by, later(180_000))).toBe(true);
		await report(first, later(240_000));
		expect(await listed()).toEqual([
			[first, later(240_000).toISOString()],
			[second, later(60_000).toISOString()],
		]);
	});
});

describe("a trade that does not finish", () => {
	test("is told to owners and admins, once, after five minutes", async () => {
		seedDeal();
		database.seed("user", [
			{ _id: admin.id, name: admin.name, role: "admin" },
			{ _id: mod.id, name: mod.name, role: "mod" },
			{ _id: ada.id, name: ada.name },
		]);
		const { _id } = await dealOffered();
		await settling(_id);
		expect(await stuckTrades(db, later(4 * 60_000))).toEqual([]);
		for (const minutes of [5, 6, 7]) {
			const at = later(minutes * 60_000);
			const ids = await stuckTrades(db, at);
			expect(ids).toEqual([_id]);
			await alertStuckTrades(db, ids, at);
		}
		const told = database
			.documents("renown_notifications")
			.filter((row) => row.title === "A trade does not finish");
		expect(told.map(({ steamId }) => steamId)).toEqual([admin.steamId]);
		expect(String(told[0]?.body)).toContain(_id);
		await driveTrade(db, _id, later(8 * 60_000));
		expect(await stuckTrades(db, later(60 * 60_000))).toEqual([]);
	});

	test("a reversal that hangs is found too", async () => {
		const { _id } = await dealDone();
		await tradesOf(db).updateOne(
			{ _id },
			{
				$set: {
					reversal: {
						at: now,
						by: { id: "example-admin", name: "Example Admin" },
						failure: null,
						n: 1,
						reason: "Example",
						state: "running",
					},
				},
			}
		);
		expect(await stuckTrades(db, later(6 * 60_000))).toEqual([_id]);
	});
});

test("everything that moves goods asks for the safe way to write and read", () => {
	const asked: unknown[] = [];
	const recording = {
		collection: (name: string, options: unknown) => {
			asked.push([name, options]);
			return {};
		},
	} as unknown as Db;
	safeCollection(recording, "example");
	tradesOf(recording);
	for (const entry of asked) {
		expect(entry).toMatchObject([
			expect.any(String),
			{
				readPreference: "primary",
				writeConcern: { journal: true, w: "majority" },
			},
		]);
	}
	expect(asked).toHaveLength(2);
});

test("an accept made again after everything is over changes nothing", async () => {
	const done = await dealDone();
	const again = await acceptOffer(db, ben.steamId, done._id, done.hash, now);
	expect(isRefusal(again) ? again.status : 200).toBeLessThan(500);
	expect(both()).toEqual(AFTER);
	expect(holdings(ada).items).toEqual([FRAME.id]);
});
