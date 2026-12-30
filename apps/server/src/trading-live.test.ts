import { describe, expect, test } from "bun:test";

import { ada, ben, cal, type TestMerc } from "./chat-routes-harness";
import {
	ADA_GIVES,
	AFTER,
	atEveryWrite,
	bars,
	BEFORE,
	BEN_GIVES,
	both,
	db,
	dies,
	expectTidy,
	HAT,
	isRefusal,
	item,
	later,
	now,
	offered,
	seedDeal,
	sweepTrades,
	tradeRow,
	useTrades,
	walletOf,
	watchedDb,
	world,
} from "./test-helpers/trade-kit";

const { joinLive, leaveLive, readLive, startLive } = await import(
	"./trading/live-trade"
);
const { confirmLive, putItems, sayLive, setReady } = await import(
	"./trading/live-table"
);
const { markOnline } = await import("./trading/presence");

// The trade counter: both mercs there, both ready, both confirm the same
// contents. Example data only.

useTrades();

const CHANGED = "The trade changed. Check both sides again.";
/** Past the moment a change of the other side locks Ready for. */
const AT = later(4000);

const online = (merc: TestMerc) =>
	markOnline(db, merc.steamId, now, () => Promise.resolve(merc.name));

/** Ada and Ben at the counter. */
async function counter(): Promise<string> {
	await online(ben);
	const started = await startLive(db, ada.steamId, ben.steamId, now);
	if (isRefusal(started)) {
		throw new Error(started.error);
	}
	await joinLive(db, ben.steamId, started._id, now);
	return started._id;
}

const revOf = (id: string) => tradeRow(id).rev;
const ready = (merc: TestMerc, id: string, on = true) =>
	setReady(db, merc.steamId, id, on, revOf(id), AT);
const confirm = (merc: TestMerc, id: string, rev = revOf(id), on = db) =>
	confirmLive(on, merc.steamId, id, rev, AT);

/** The deal on the table, both ready. */
async function laidOut(): Promise<string> {
	const id = await counter();
	await putItems(db, ada.steamId, id, ADA_GIVES, now);
	await putItems(db, ben.steamId, id, BEN_GIVES, now);
	await ready(ada, id);
	await ready(ben, id);
	return id;
}

describe("a live trade", () => {
	test("goes through when both confirmed, and only then", async () => {
		const total = world();
		const id = await laidOut();
		expect((await confirm(ada, id))?.refused).toBeNull();
		expect(both()).toEqual(BEFORE);
		expect((await confirm(ben, id))?.refused).toBeNull();
		expect(tradeRow(id).status).toBe("complete");
		expect(both()).toEqual(AFTER);
		expect(world()).toEqual(total);
		await confirm(ada, id);
		await confirm(ben, id);
		expect(both()).toEqual(AFTER);
		await expectTidy(id);
	});

	test("both confirm at the same moment, twice", async () => {
		const id = await laidOut();
		const rev = revOf(id);
		await Promise.all([
			confirm(ada, id, rev),
			confirm(ben, id, rev),
			confirm(ada, id, rev),
			confirm(ben, id, rev),
		]);
		await confirm(ada, id);
		await confirm(ben, id);
		expect(both()).toEqual(AFTER);
		await expectTidy(id);
	});

	test("a last-second change takes back both confirms", async () => {
		const id = await laidOut();
		const seen = revOf(id);
		await confirm(ada, id);
		// Ben takes his item away and presses confirm for himself.
		await putItems(db, ben.steamId, id, [bars(1)], AT);
		const { live } = tradeRow(id);
		expect([live?.a.confirmed, live?.b.confirmed]).toEqual([false, false]);
		expect([live?.a.ready, live?.b.ready]).toEqual([false, false]);
		expect((await confirm(ben, id))?.refused?.error).toBe(
			"Both of you must be ready first."
		);
		expect((await confirm(ada, id, seen))?.refused).not.toBeNull();
		await setReady(db, ada.steamId, id, true, revOf(id), later(9000));
		await setReady(db, ben.steamId, id, true, revOf(id), later(9000));
		expect((await confirm(ada, id, seen))?.refused?.error).toBe(CHANGED);
		expect((await confirm(ben, id, seen))?.refused?.error).toBe(CHANGED);
		expect(both()).toEqual(BEFORE);
	});

	test("nobody can be ready right after the other side changed", async () => {
		const id = await counter();
		await putItems(db, ada.steamId, id, [bars(5)], now);
		const soon = await setReady(
			db,
			ben.steamId,
			id,
			true,
			revOf(id),
			later(1000)
		);
		expect(soon?.refused?.error).toBe(
			"The other side just changed. Look at it first."
		);
		expect((await ready(ben, id))?.refused).toBeNull();
	});

	test("a change at any write of the last confirm: all of it or nothing", async () => {
		await atEveryWrite(async (nth) => {
			seedDeal();
			const total = world();
			const id = await laidOut();
			await confirm(ada, id);
			const watched = watchedDb(nth, () =>
				putItems(db, ada.steamId, id, [bars(1)], AT)
			);
			await confirm(ben, id, revOf(id), watched.db);
			await sweepTrades(db, AT);
			const done = tradeRow(id).status === "complete";
			expect(both()).toEqual(done ? AFTER : BEFORE);
			expect(world()).toEqual(total);
			await expectTidy(id);
			return watched.reached();
		});
	});

	test("one leaves at any write of the last confirm: the same", async () => {
		await atEveryWrite(async (nth) => {
			seedDeal();
			const id = await laidOut();
			await confirm(ada, id);
			const watched = watchedDb(nth, () => leaveLive(db, ada.steamId, id, AT));
			await confirm(ben, id, revOf(id), watched.db);
			await sweepTrades(db, AT);
			const { status } = tradeRow(id);
			expect(["cancelled", "complete"]).toContain(status);
			expect(both()).toEqual(status === "complete" ? AFTER : BEFORE);
			await expectTidy(id);
			return watched.reached();
		});
	});

	test("stopped after every single write of the last confirm", async () => {
		const writes = await atEveryWrite(async (nth) => {
			seedDeal();
			const total = world();
			const id = await laidOut();
			await confirm(ada, id);
			const died = await dies(nth, (broken) =>
				confirm(ben, id, revOf(id), broken)
			);
			// Ada's window asks again a second later.
			await readLive(db, ada.steamId, id, AT);
			const { status } = tradeRow(id);
			expect(["complete", "open"]).toContain(status);
			expect(both()).toEqual(status === "complete" ? AFTER : BEFORE);
			expect(world()).toEqual(total);
			await expectTidy(id);
			return died;
		});
		expect(writes).toBeGreaterThan(10);
	});

	test("nobody but the two can see it or touch it", async () => {
		const id = await laidOut();
		expect(await readLive(db, cal.steamId, id, AT)).toBeNull();
		expect(await joinLive(db, cal.steamId, id, AT)).toBeNull();
		expect(await leaveLive(db, cal.steamId, id, AT)).toBeNull();
		expect(await putItems(db, cal.steamId, id, [bars(1)], AT)).toBeNull();
		expect(await sayLive(db, cal.steamId, id, "Hello", AT)).toBeNull();
		expect(await ready(cal, id)).toBeNull();
		expect(await confirm(cal, id)).toBeNull();
	});

	test("puts down only what is there and in no other offer", async () => {
		await offered(ada, cal, [bars(90), item(HAT)], []);
		const id = await counter();
		for (const stack of [bars(20), item(HAT), bars(500)]) {
			const answer = await putItems(db, ada.steamId, id, [stack], now);
			expect(answer?.refused).not.toBeNull();
		}
		expect(tradeRow(id).aGives).toEqual([]);
	});

	test("ends by itself when both walk away, and frees what lay there", async () => {
		const id = await laidOut();
		await sweepTrades(db, later(60 * 60_000));
		expect(tradeRow(id).status).toBe("expired");
		expect(walletOf(ada).holds ?? []).toEqual([]);
		expect(both()).toEqual(BEFORE);
	});

	test("two mercs share one trade, whoever asks first", async () => {
		await online(ben);
		await online(ada);
		const one = await startLive(db, ada.steamId, ben.steamId, now);
		const two = await startLive(db, ben.steamId, ada.steamId, now);
		const again = await startLive(db, ada.steamId, ben.steamId, now);
		const ids = [one, two, again].map((trade) =>
			isRefusal(trade) ? trade.error : trade._id
		);
		expect(new Set(ids).size).toBe(1);
	});

	test("an offline merc cannot be called to the counter", async () => {
		expect(isRefusal(await startLive(db, ada.steamId, cal.steamId, now))).toBe(
			true
		);
	});
});
