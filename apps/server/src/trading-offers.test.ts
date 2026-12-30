import { describe, expect, test } from "bun:test";
import type { TradeRules } from "@renown/game-data";

import { ada, admin, ben, cal, database } from "./chat-routes-harness";
import { addRow } from "./test-helpers/staff-session";
import {
	acceptOffer,
	ADA_GIVES,
	AFTER,
	atEveryWrite,
	bankRunHeads,
	bars,
	barsOf,
	BEFORE,
	BEN_GIVES,
	BIG,
	both,
	buyCosmetic,
	closeOffer,
	createOffer,
	creditBars,
	db,
	dealDone,
	dealOffered,
	draft,
	equipCosmetic,
	expectTidy,
	FRAME,
	HAT,
	HEAD,
	heads,
	holdings,
	isRefusal,
	item,
	KIT_RULES,
	later,
	now,
	offered,
	OPEN_OFFERS_MAX,
	refused,
	saveTradeRules,
	seedDeal,
	seedMerc,
	startOver,
	sweepTrades,
	THIRD,
	tradeRow,
	useTrades,
	walletOf,
	watchedDb,
	world,
} from "./test-helpers/trade-kit";

// Trade offers: what goes over, and that nothing is ever there twice or lost
// when two things happen at once. Example data only.

useTrades();

const accept = (id: string, hash: string, at = now) =>
	acceptOffer(db, ben.steamId, id, hash, at);
const DAY = 86_400_000;

describe("an offer", () => {
	test("hands both sides over, with the ledger and both histories", async () => {
		const total = world();
		const done = await dealDone();
		expect(done.status).toBe("accepted");
		expect(both()).toEqual(AFTER);
		expect(world()).toEqual(total);
		await expectTidy(done._id);
		const rows = database.documents("renown_trade_history");
		expect(rows.map((row) => row.steamId).sort()).toEqual([
			ada.steamId,
			ben.steamId,
		]);
		const told = database.documents("renown_notifications");
		expect(told.map((row) => row.kind).sort()).toEqual([
			"trade_accepted",
			"trade_offer",
		]);
	});

	test("accepted again, it changes nothing and says it went through", async () => {
		const done = await dealDone();
		for (let again = 0; again < 3; again++) {
			expect(refused(await accept(done._id, done.hash))).toBeNull();
		}
		expect(both()).toEqual(AFTER);
		await expectTidy(done._id);
	});

	test("sent twice by one press, it is one offer", async () => {
		const [one, two] = await Promise.all([dealOffered(), dealOffered()]);
		const three = await dealOffered();
		expect(new Set([one._id, two._id, three._id]).size).toBe(1);
		expect(database.documents("renown_trades")).toHaveLength(1);
		expect(walletOf(ada).holds).toHaveLength(1);
	});

	test("goes through only with the contents the merc saw", async () => {
		const offer = await dealOffered();
		expect(refused(await accept(offer._id, "something-else"))).toBe(
			"That is not what this offer says now. Look at it again."
		);
		expect(both()).toEqual(BEFORE);
	});

	test("nobody else can take, see or close it", async () => {
		const { _id, hash } = await dealOffered();
		expect(await acceptOffer(db, cal.steamId, _id, hash, now)).toBeNull();
		expect(await closeOffer(db, cal.steamId, _id, "decline", now)).toBeNull();
		expect(refused(await acceptOffer(db, ada.steamId, _id, hash, now))).toBe(
			"Only the other merc can accept your offer."
		);
		expect(tradeRow(_id).status).toBe("open");
	});

	test("runs out after its days, and frees what it held", async () => {
		const offer = await dealOffered();
		const at = later(15 * DAY);
		expect(refused(await accept(offer._id, offer.hash, at))).toBe(
			"That offer has expired."
		);
		expect(tradeRow(offer._id).status).toBe("expired");
		expect(walletOf(ada).holds).toEqual([]);
		const second = await offered(ada, ben, [item(HAT)], [], "example-press-2");
		await sweepTrades(db, at);
		expect(tradeRow(second._id).status).toBe("expired");
	});

	test("a counter offer closes the one it answers", async () => {
		const first = await dealOffered();
		const counter = await createOffer(
			db,
			ben.steamId,
			draft(ada, [item(FRAME)], [item(HAT)], "example-press-2", first._id),
			now
		);
		if (!counter || isRefusal(counter)) {
			throw new Error("No counter offer");
		}
		expect(tradeRow(first._id).status).toBe("countered");
		const done = await acceptOffer(
			db,
			ada.steamId,
			counter._id,
			counter.hash,
			now
		);
		expect(refused(done)).toBeNull();
		expect(holdings(ada).items).toEqual([FRAME.id]);
		await expectTidy(counter._id);
	});
});

describe("two at once", () => {
	const endings = {
		"both sides accept, three times": (id: string, hash: string) => [
			accept(id, hash),
			accept(id, hash),
			accept(id, hash),
		],
		"one accepts while the other takes it back": (id: string, hash: string) => [
			accept(id, hash),
			closeOffer(db, ada.steamId, id, "cancel", now),
		],
		"accepted and turned down in two tabs": (id: string, hash: string) => [
			closeOffer(db, ben.steamId, id, "decline", now),
			accept(id, hash),
		],
	};
	for (const [name, calls] of Object.entries(endings)) {
		test(name, async () => {
			const total = world();
			const { _id, hash } = await dealOffered();
			await Promise.all(calls(_id, hash));
			const { status } = tradeRow(_id);
			expect(both()).toEqual(status === "accepted" ? AFTER : BEFORE);
			expect(world()).toEqual(total);
			await expectTidy(_id);
		});
	}

	// The rival runs whole, right before each single write of the accept.
	const rivals: Record<
		string,
		{
			gain?: { bars?: number; head?: string };
			run(id: string, hash: string): Promise<unknown>;
		}
	> = {
		"a wave pays the giver": {
			gain: { bars: 5 },
			run: () =>
				creditBars(db, ada.steamId, 5, "Wave 1", "wave:example:1", now),
		},
		"a wave pays the taker": {
			gain: { bars: 7 },
			run: () =>
				creditBars(db, ben.steamId, 7, "Wave 1", "wave:example:1", now),
		},
		"another accept": { run: accept },
		"a run banks a head": {
			gain: { head: HEAD },
			run: () =>
				bankRunHeads(db, {
					now,
					runId: "example-run",
					sack: { [HEAD]: 1 },
					serverId: "teufort-01",
					steamId: ada.steamId,
				}),
		},
		"the giver buys with the bars": {
			run: () => buyCosmetic(db, ada.steamId, THIRD.id, now),
		},
		"the giver puts the item on": {
			run: () => equipCosmetic(db, ada.steamId, HAT.kind, HAT.id, now),
		},
		"the giver takes it back": {
			run: (id) => closeOffer(db, ada.steamId, id, "cancel", now),
		},
		"the round of the sweep": { run: () => sweepTrades(db, now) },
		"the taker turns it down": {
			run: (id) => closeOffer(db, ben.steamId, id, "decline", now),
		},
	};
	for (const [name, rival] of Object.entries(rivals)) {
		test(`${name}, at every write of an accept`, async () => {
			const writes = await atEveryWrite(async (nth) => {
				seedDeal();
				const total = world();
				const { _id, hash } = await dealOffered();
				const watched = watchedDb(nth, () => rival.run(_id, hash));
				await acceptOffer(watched.db, ben.steamId, _id, hash, now);
				await sweepTrades(db, now);
				if (!watched.reached()) {
					return false;
				}
				const end = world();
				const bought = end.items.includes(THIRD.id);
				expect(end.bars).toBe(
					total.bars + (rival.gain?.bars ?? 0) - (bought ? barsOf(THIRD) : 0)
				);
				expect(end.items.filter((id) => id !== THIRD.id)).toEqual(total.items);
				const more = rival.gain?.head;
				expect(end.heads).toEqual({
					...total.heads,
					...(more ? { [more]: (total.heads[more] ?? 0) + 1 } : {}),
				});
				const { status } = tradeRow(_id);
				expect(["accepted", "cancelled", "declined", "failed"]).toContain(
					status
				);
				// Whole or not at all: the item says which.
				expect(holdings(ben).items.includes(HAT.id)).toBe(
					status === "accepted"
				);
				expect(holdings(ada).items.includes(FRAME.id)).toBe(
					status === "accepted"
				);
				await expectTidy(_id);
				return true;
			});
			expect(writes).toBeGreaterThan(10);
		});
	}

	test("one item promised to two mercs goes to one of them", async () => {
		await atEveryWrite(async (nth) => {
			seedDeal();
			const total = world();
			const first = await offered(ada, ben, [bars(10)], [item(FRAME)]);
			const second = await offered(cal, ben, [bars(20)], [item(FRAME)]);
			const watched = watchedDb(nth, () => accept(second._id, second.hash));
			await acceptOffer(watched.db, ben.steamId, first._id, first.hash, now);
			await sweepTrades(db, now);
			expect(world()).toEqual(total);
			const done = [first, second].filter(
				({ _id }) => tradeRow(_id).status === "accepted"
			);
			expect(done.length).toBeLessThanOrEqual(1);
			expect(
				[ada, cal].filter((merc) => holdings(merc).items.includes(FRAME.id))
			).toHaveLength(done.length);
			await expectTidy(first._id);
			await expectTidy(second._id);
			return watched.reached();
		});
	});
});

describe("what lies in an open offer", () => {
	test("cannot go into a second one, and held bars cannot be spent", async () => {
		await offered(ada, ben, [bars(90), item(HAT), heads(HEAD, 5)], []);
		for (const give of [bars(20), item(HAT), heads(HEAD, 1)]) {
			const again = await createOffer(
				db,
				ada.steamId,
				draft(cal, [give], [], `example-press-${give.itemId}`),
				now
			);
			expect(refused(again)).toContain("You do not have");
		}
		expect(await buyCosmetic(db, ada.steamId, THIRD.id, now)).toEqual({
			error: "Some of your bars are in an open trade. Close it first.",
			status: 409,
		});
	});

	test("is free again when a crash left the hold of a closed one", async () => {
		const { _id } = await offered(ada, ben, [bars(100)], []);
		// Closed, and the request died before it freed the bars.
		await database
			.collection("renown_trades")
			.updateOne({ _id }, { $set: { status: "cancelled" } });
		expect(await buyCosmetic(db, ada.steamId, THIRD.id, now)).toBeNull();
	});

	test("does not go through when it is gone by then", async () => {
		const gone = {
			"bars spent before trading opened": { bars: 0 },
			"the item taken away": { owned: [] },
		};
		for (const change of Object.values(gone)) {
			seedDeal();
			const { _id, hash } = await dealOffered();
			await database
				.collection("renown_cosmetics")
				.updateOne({ _id: ada.steamId }, { $set: change });
			const before = both();
			expect(refused(await accept(_id, hash))).not.toBeNull();
			expect(both()).toEqual(before);
		}
	});
});

describe("what a merc may give", () => {
	const give = async (...stacks: ReturnType<typeof bars>[]) =>
		refused(
			await createOffer(
				db,
				ada.steamId,
				draft(cal, stacks, [], `example-press-${Math.random()}`),
				now
			)
		);

	test("not what play or a reward gave, also when it was bought too", async () => {
		expect(await give(item(HAT))).toBeNull();
		seedDeal();
		addRow("renown_reward_grants", {
			_id: "example-gift",
			at: now,
			itemId: HAT.id,
			kind: "avatar_hat",
			steamId: ada.steamId,
		});
		expect(await give(item(HAT))).toContain("not have");
		// Owned without a paid entry: nobody knows where it came from.
		startOver();
		seedMerc(ada, { wallet: { owned: [HAT.id] } });
		seedMerc(cal);
		expect(await give(item(HAT))).toContain("not have");
	});

	test("an item that came by a trade goes on, and can be bought again", async () => {
		await dealDone();
		const on = await offered(ben, cal, [item(HAT)], [bars(5)], "example-on");
		const done = await acceptOffer(db, cal.steamId, on._id, on.hash, now);
		expect(refused(done)).toBeNull();
		expect(holdings(cal).items).toEqual([HAT.id]);
		await creditBars(db, ada.steamId, 900, "Example", "example:bars", now);
		expect(await buyCosmetic(db, ada.steamId, HAT.id, now)).toBeNull();
		expect(await buyCosmetic(db, ada.steamId, HAT.id, now)).toEqual({
			error: "Already in your backpack",
			status: 409,
		});
		expect(holdings(ada).items).toEqual([FRAME.id, HAT.id].sort());
		await expectTidy(on._id);
		// The one bought again is a paid one, so it trades too.
		await offered(ada, ben, [item(HAT)], [], "example-again");
	});

	test("nothing that is not theirs, not known, or not a whole number", async () => {
		expect(await give(item(FRAME))).toContain("not have");
		expect(await give(bars(101))).toContain("not have");
		expect(await give(heads(HEAD, 6))).toContain("not have");
		expect(await give({ count: 1, itemId: "token:class:elite:medic" })).toBe(
			"That item cannot be traded."
		);
		expect(await give(item(HAT), item(HAT))).toContain("cannot be traded");
		expect(await give(bars(-5))).toContain("cannot be traded");
		expect(await give()).toBe("Put at least one item down first.");
		expect(both()).toEqual(BEFORE);
	});

	test("an item the other merc has already is refused", async () => {
		startOver();
		seedMerc(ada, { items: [HAT] });
		seedMerc(cal, { items: [HAT] });
		expect(await give(item(HAT))).toContain("already has");
	});
});

describe("the rules", () => {
	const rules = (change: Partial<TradeRules>) =>
		saveTradeRules(db, { ...KIT_RULES, ...change }, admin, now);

	test("too few missions, a ban or a closed post stops both sides", async () => {
		await rules({ missions: 4 });
		const send = () =>
			createOffer(db, ada.steamId, draft(ben, [bars(1)], []), now);
		expect(refused(await send())).toBe(
			"Clear 4 missions to open the trading post. You have cleared 3."
		);
		await rules({ bars: false, heads: false, items: false });
		expect(refused(await send())).toContain("Trading is closed");
	});

	test("a barred item cannot go, also from an offer sent before", async () => {
		const { _id, hash } = await dealOffered();
		await rules({ blockedItems: [HAT.id] });
		expect(refused(await accept(_id, hash))).toContain("cannot be traded");
		expect(both()).toEqual(BEFORE);
	});

	test("a day's limits count each swap once, and hold for two at once", async () => {
		await rules({ dailyBars: 50, dailyTrades: 5 });
		const first = await offered(ada, ben, [bars(40)], [], "example-day-1");
		const second = await offered(ada, cal, [bars(40)], [], "example-day-2");
		await Promise.all([
			accept(first._id, first.hash),
			acceptOffer(db, cal.steamId, second._id, second.hash, now),
		]);
		await sweepTrades(db, now);
		expect(holdings(ada).bars).toBe(60);
		expect(walletOf(ada).tradeDay?.bars).toBe(40);
		await expectTidy(first._id);
		await expectTidy(second._id);
	});

	test("open offers have a most", async () => {
		for (let n = 0; n < OPEN_OFFERS_MAX; n++) {
			await offered(ada, ben, [bars(1)], [], `example-many-${n}`);
		}
		expect(
			refused(
				await createOffer(
					db,
					ada.steamId,
					draft(ben, [bars(1)], [], "example-last"),
					now
				)
			)
		).toContain("open offers");
	});

	test("heads past the other merc's cap do not go", async () => {
		startOver();
		seedMerc(ada, { heads: { [BIG]: 100_000 } });
		seedMerc(ben);
		const sent = await createOffer(
			db,
			ada.steamId,
			draft(ben, [heads(BIG, 100_000)], []),
			now
		);
		expect(refused(sent)).toContain("no room");
	});

	test("the Heavy's heads trade whichever id they are kept under", async () => {
		startOver();
		seedMerc(ada, { heads: { heavy: 2, "heavyweapons:robot": 3 } });
		seedMerc(ben);
		const offer = await offered(ada, ben, [heads("heavy", 4)], []);
		expect(refused(await accept(offer._id, offer.hash))).toBeNull();
		expect(holdings(ada).heads).toEqual({ heavy: 1 });
		expect(holdings(ben).heads).toEqual({ heavy: 4 });
	});

	test("the deal used here is the one both sides see", async () => {
		const offer = await dealOffered();
		expect(offer.aGives).toHaveLength(ADA_GIVES.length);
		expect(offer.bGives).toHaveLength(BEN_GIVES.length);
	});
});
