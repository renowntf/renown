import { describe, expect, test } from "bun:test";

import { ada, admin, ben, cal } from "./chat-routes-harness";
import {
	acceptOffer,
	AFTER,
	atEveryWrite,
	bars,
	BEFORE,
	both,
	buyCosmetic,
	createOffer,
	creditBars,
	db,
	dealDone,
	dealOffered,
	dies,
	draft,
	equipCosmetic,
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
	reverseTrade,
	seedDeal,
	sweepTrades,
	THIRD,
	tradeRow,
	useTrades,
	walletOf,
	watchedDb,
	world,
} from "./test-helpers/trade-kit";

const { lookOf } = await import("./cosmetics-store");

// A trade that stops in the middle, after each single write it makes, and a
// staff reversal. Example data only.

useTrades();

const SOON = later(5 * 60_000);
const STAFF = {
	by: { id: admin.id, name: admin.name },
	reason: "Example reason",
};
const reverse = (id: string, on = db, at = now) =>
	reverseTrade(on, id, STAFF, at);
/** The words of a refusal once Ben gave the item away. */
const TRADED_ON = `traded ${HAT.name} on. Nothing was taken back.`;

/** One merc gives the item of the deal to another, this many minutes later. */
const passOffered = (from: typeof ben, to: typeof ben, minute: number) =>
	offered(
		from,
		to,
		[item(HAT)],
		[],
		`example-pass-${minute}`,
		later(minute * 60_000)
	);
async function passed(from: typeof ben, to: typeof ben, minute: number) {
	const { _id, hash } = await passOffered(from, to, minute);
	const at = later(minute * 60_000);
	expect(refused(await acceptOffer(db, to.steamId, _id, hash, at))).toBeNull();
	return _id;
}
/** Ben buys the same item in the Store, with bars from outside. */
async function benBuysAnother(): Promise<void> {
	await creditBars(db, ben.steamId, 500, "Example", "example:more", now);
	await buyCosmetic(db, ben.steamId, HAT.id, now);
}

describe("a stop after every single write", () => {
	test("of an accept: the merc presses again", async () => {
		const writes = await atEveryWrite(async (nth) => {
			seedDeal();
			const total = world();
			const { _id, hash } = await dealOffered();
			const died = await dies(nth, (broken) =>
				acceptOffer(broken, ben.steamId, _id, hash, now)
			);
			const again = await acceptOffer(db, ben.steamId, _id, hash, now);
			expect(refused(again)).toBeNull();
			expect(tradeRow(_id).status).toBe("accepted");
			expect(both()).toEqual(AFTER);
			expect(world()).toEqual(total);
			await expectTidy(_id);
			return died;
		});
		expect(writes).toBeGreaterThan(10);
	});

	test("of an accept: nobody comes back, the sweep ends it", async () => {
		const writes = await atEveryWrite(async (nth) => {
			seedDeal();
			const total = world();
			const { _id, hash } = await dealOffered();
			const died = await dies(nth, (broken) =>
				acceptOffer(broken, ben.steamId, _id, hash, now)
			);
			await sweepTrades(db, SOON);
			const { status } = tradeRow(_id);
			expect(["accepted", "open"]).toContain(status);
			expect(both()).toEqual(status === "open" ? BEFORE : AFTER);
			expect(world()).toEqual(total);
			await expectTidy(_id);
			return died;
		});
		expect(writes).toBeGreaterThan(10);
	});

	test("of the sweep itself, which the next round ends", async () => {
		await atEveryWrite(async (nth) => {
			seedDeal();
			const total = world();
			const { _id, hash } = await dealOffered();
			await dies(6, (broken) =>
				acceptOffer(broken, ben.steamId, _id, hash, now)
			);
			const died = await dies(nth, (broken) => sweepTrades(broken, SOON));
			await sweepTrades(db, later(10 * 60_000));
			const { status } = tradeRow(_id);
			expect(both()).toEqual(status === "open" ? BEFORE : AFTER);
			expect(world()).toEqual(total);
			await expectTidy(_id);
			return died;
		});
	});

	test("while a trade that fell through hands everything back", async () => {
		// Ben's item goes to Cal right before write `at`; the accept then stops
		// at write `stopAt`.
		const story = async (at: number, stopAt: number) => {
			seedDeal();
			const total = world();
			const first = await dealOffered();
			const second = await offered(cal, ben, [bars(20)], [item(FRAME)]);
			const watched = watchedDb(
				at,
				() => acceptOffer(db, ben.steamId, second._id, second.hash, now),
				stopAt
			);
			try {
				await acceptOffer(watched.db, ben.steamId, first._id, first.hash, now);
			} catch {
				// The crash.
			}
			await sweepTrades(db, SOON);
			expect(world()).toEqual(total);
			await expectTidy(first._id);
			await expectTidy(second._id);
			return {
				fell: tradeRow(first._id).status === "failed",
				seen: watched.seen(),
			};
		};
		const writes = await atEveryWrite(
			async (nth) => (await story(nth, 0)).seen >= nth
		);
		let deepest = 0;
		let last = 0;
		for (let at = 1; at <= writes; at++) {
			const { fell, seen } = await story(at, 0);
			if (fell) {
				deepest = at;
				last = seen;
			}
		}
		expect(deepest).toBeGreaterThan(0);
		for (let stopAt = deepest; stopAt <= last; stopAt++) {
			await story(deepest, stopAt);
		}
	});

	test("of sending an offer: the same press makes one", async () => {
		await atEveryWrite(async (nth) => {
			seedDeal();
			const wanted = draft(ben, [bars(40), item(HAT)], []);
			const died = await dies(nth, (broken) =>
				createOffer(broken, ada.steamId, wanted, now)
			);
			const made = await createOffer(db, ada.steamId, wanted, now);
			if (!made || isRefusal(made)) {
				throw new Error(made?.error ?? "No offer");
			}
			expect(walletOf(ada).holds).toHaveLength(1);
			await acceptOffer(db, ben.steamId, made._id, made.hash, now);
			expect(holdings(ben).items).toEqual([FRAME.id, HAT.id].sort());
			expect(holdings(ada).bars).toBe(60);
			await expectTidy(made._id);
			return died;
		});
	});
});

describe("a staff reversal", () => {
	test("puts everything back, once, however often it is asked for", async () => {
		const total = world();
		const { _id } = await dealDone();
		const [one, two] = await Promise.all([reverse(_id), reverse(_id)]);
		await reverse(_id);
		expect([refused(one), refused(two)]).toContain(null);
		expect(both()).toEqual(BEFORE);
		expect(world()).toEqual(total);
		expect(tradeRow(_id).reversal?.state).toBe("done");
		await expectTidy(_id);
	});

	test("stopped after every single write, it ends whole", async () => {
		const writes = await atEveryWrite(async (nth) => {
			seedDeal();
			const total = world();
			const { _id } = await dealDone();
			const died = await dies(nth, (broken) => reverse(_id, broken));
			await sweepTrades(db, SOON);
			const back = tradeRow(_id).reversal !== null;
			expect(both()).toEqual(back ? BEFORE : AFTER);
			expect(world()).toEqual(total);
			await reverse(_id);
			expect(both()).toEqual(BEFORE);
			await expectTidy(_id);
			return died;
		});
		expect(writes).toBeGreaterThan(10);
	});

	test("refuses when the bars are spent, and works once there are enough", async () => {
		const { _id } = await dealDone();
		expect(await buyCosmetic(db, ben.steamId, THIRD.id, now)).toBeNull();
		const held = both();
		const answer = await reverse(_id);
		expect(refused(answer) ?? tradeRow(_id).reversal?.failure).toContain("bar");
		expect(both()).toEqual(held);
		expect(holdings(ben).bars).toBeGreaterThanOrEqual(0);
		await creditBars(db, ben.steamId, 30, "Example", "example:back", now);
		await reverse(_id);
		expect(holdings(ada)).toEqual(BEFORE.ada);
		expect(holdings(ben).items).toEqual([FRAME.id, THIRD.id].sort());
		await expectTidy(_id);
	});

	test("refuses when an item was traded on", async () => {
		const { _id } = await dealDone();
		const on = await offered(ben, cal, [item(HAT)], [], "example-on");
		await acceptOffer(db, cal.steamId, on._id, on.hash, now);
		const held = both();
		const answer = await reverse(_id);
		const why = refused(answer) ?? tradeRow(_id).reversal?.failure ?? "";
		expect(why).toContain(HAT.name);
		expect(both()).toEqual(held);
		expect(holdings(cal).items).toEqual([HAT.id]);
	});

	test("takes a chain of trades back, the latest one first", async () => {
		const total = world();
		const first = await dealDone();
		const second = await passed(ben, cal, 1);
		const third = await passed(cal, ben, 2);
		// Later than all three, so the swaps back are later trades too.
		const back = (id: string) => reverse(id, db, later(3 * 60_000));

		// Ben has the item again, but not through this trade.
		expect(refused(await back(first._id))).toContain(TRADED_ON);
		expect(refused(await back(third))).toBeNull();
		expect(refused(await back(first._id))).toContain(TRADED_ON);
		expect(refused(await back(second))).toBeNull();
		expect(both()).toEqual(AFTER);
		expect(refused(await back(first._id))).toBeNull();
		expect(both()).toEqual(BEFORE);
		expect(world()).toEqual(total);
		await expectTidy(first._id);
	});

	test("waits for a later trade that stopped in the middle", async () => {
		let waited = 0;
		await atEveryWrite(async (nth) => {
			seedDeal();
			const { _id } = await dealDone();
			const pass = await passOffered(ben, cal, 1);
			const died = await dies(nth, (broken) =>
				acceptOffer(broken, cal.steamId, pass._id, pass.hash, SOON)
			);
			await benBuysAnother();
			const middle = tradeRow(pass._id).status === "settling";
			const answer = refused(await reverse(_id, db, SOON));
			await sweepTrades(db, SOON);
			if (middle) {
				waited += 1;
				expect(answer).toContain("not finished yet");
				expect(tradeRow(_id).reversal).toBeNull();
			}
			if (tradeRow(pass._id).status === "accepted") {
				expect(holdings(cal).items).toEqual([HAT.id]);
				expect(refused(await reverse(_id, db, SOON))).toContain(TRADED_ON);
			}
			await expectTidy(_id);
			await expectTidy(pass._id);
			return died;
		});
		expect(waited).toBeGreaterThan(5);
	});

	test("asks again when it stopped before its swap", async () => {
		const { _id } = await dealDone();
		await dies(2, (broken) => reverse(_id, broken));
		expect(tradeRow(_id).reversal?.state).toBe("running");
		expect(tradeRow(`${_id}-r1`)).toBeUndefined();

		await passed(ben, cal, 1);
		await benBuysAnother();
		const held = both();
		await sweepTrades(db, SOON);
		await sweepTrades(db, later(10 * 60_000));
		expect(tradeRow(_id).reversal?.state).toBe("failed");
		expect(tradeRow(_id).reversal?.failure).toContain(TRADED_ON);
		expect(tradeRow(`${_id}-r1`).status).toBe("failed");
		expect(both()).toEqual(held);
		expect(holdings(ben).items).toContain(HAT.id);
		expect(holdings(cal).items).toEqual([HAT.id]);
		await expectTidy(_id);
	});

	test("takes an item off the merc who wears it", async () => {
		const { _id } = await dealDone();
		await equipCosmetic(db, ben.steamId, HAT.kind, HAT.id, now);
		expect(Object.values(lookOf(walletOf(ben)))).toContain(HAT.id);
		await reverse(_id);
		expect(both()).toEqual(BEFORE);
		// The slot keeps the id; every look is read through what is owned.
		expect(Object.values(lookOf(walletOf(ben)))).not.toContain(HAT.id);
	});

	test("is only for a trade that went through, never for a reversal", async () => {
		const open = await dealOffered();
		expect(refused(await reverse(open._id))).toBe(
			"Only a trade that went through can be taken back."
		);
		await acceptOffer(db, ben.steamId, open._id, open.hash, now);
		await reverse(open._id);
		expect(refused(await reverse(`${open._id}-r1`))).toBe(
			"Only a trade that went through can be taken back."
		);
		expect(await reverse("o_nothing")).toBeNull();
	});
});
