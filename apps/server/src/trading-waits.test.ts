import { describe, expect, test } from "bun:test";
import {
	DEFAULT_TRADE_RULES,
	parseTradeBoard,
	type TradeRules,
} from "@renown/game-data";

import {
	ada,
	advance,
	ben,
	cal,
	database,
	request,
	send,
	setSession,
	signIn,
	type TestMerc,
} from "./chat-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";
import {
	acceptOffer,
	bars,
	closeOffer,
	createOffer,
	db,
	draft,
	expectTidy,
	holdings,
	isRefusal,
	later,
	now,
	offered,
	refused,
	saveTradeRules,
	tradeRow,
	useTrades,
} from "./test-helpers/trade-kit";

const { joinLive, startLive } = await import("./trading/live-trade");
const { putItems, setReady } = await import("./trading/live-table");
const { markOnline } = await import("./trading/presence");

// The waits of trading: after a Steam account is linked, after a sign-in, and
// before a large or one-sided offer goes through. Example data only.

useTrades();

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const STAFF = { id: "example-admin", name: "Example Admin" };
const TRADES = "/api/renown/trades";

const rules = (change: Partial<TradeRules> = {}) =>
	saveTradeRules(db, { ...DEFAULT_TRADE_RULES, ...change }, STAFF, now);
const accept = (merc: TestMerc, id: string, at: Date) =>
	acceptOffer(db, merc.steamId, id, tradeRow(id).hash, at);
const told = (merc: TestMerc) =>
	database
		.documents("renown_notifications")
		.filter((row) => row.steamId === merc.steamId)
		.map((row) => String(row.body));

function linked(merc: TestMerc, createdAt: Date | string): void {
	database.seed(
		"account",
		database
			.documents("account")
			.map((row) =>
				row.accountId === merc.steamId ? { ...row, createdAt } : row
			)
	);
}

describe("a Steam account linked a short time ago", () => {
	test("sends and accepts nothing for seven days, and can still decline", async () => {
		await rules();
		const open = await offered(ada, ben, [bars(5)], [], "example-early-1");
		linked(ben, later(-DAY));
		const sent = await createOffer(
			db,
			ben.steamId,
			draft(ada, [bars(5)], [], "example-early-2"),
			now
		);
		expect(refused(sent)).toBe(
			"Your Steam account is new on Renown. You can trade in 6 days."
		);
		expect(refused(await accept(ben, open._id, now))).toContain("is new");
		const to = draft(ben, [bars(5)], [], "example-early-3");
		expect(refused(await createOffer(db, ada.steamId, to, now))).toBe(
			`${ben.name} cannot trade right now.`
		);
		await markOnline(db, ada.steamId, now, () => Promise.resolve(ada.name));
		expect(
			refused(await startLive(db, ben.steamId, ada.steamId, now))
		).toContain("is new");
		const no = await closeOffer(db, ben.steamId, open._id, "decline", now);
		expect(refused(no)).toBeNull();
	});

	test("trades once the days are over, and at once when staff ask for none", async () => {
		linked(ada, later(-7 * DAY).toISOString());
		await rules();
		await offered(ada, ben, [bars(1)], [], "example-old-1");
		linked(ada, now);
		expect(
			refused(
				await createOffer(
					db,
					ada.steamId,
					draft(ben, [bars(1)], [], "example-old-2"),
					now
				)
			)
		).toContain("7 days");
		await rules({ steamDays: 0 });
		await offered(ada, ben, [bars(1)], [], "example-old-3");
	});
});

describe("a new sign-in", () => {
	const signedIn = (merc: TestMerc, at: Date) =>
		setSession({
			session: { createdAt: at, id: "example-session" } as never,
			user: { id: merc.id, image: null, name: merc.name },
		});
	const post = (path: string, body: unknown) =>
		send("POST", `${TRADES}/${path}`, body, { origin: TEST_ORIGIN });

	test("puts nothing into a trade for a day; ending one never waits", async () => {
		await rules();
		const open = await offered(ada, ben, [bars(5)], [], "example-session-1");
		signedIn(ben, later(-HOUR));
		const waits =
			"You signed in here a short time ago. You can trade here in 23 hours.";
		const board = parseTradeBoard(await (await request(TRADES)).json());
		expect(board?.blockedReason).toBe(waits);
		for (const [path, body] of [
			["offers", draft(ada, [bars(1)], [], "example-session-2")],
			[`offers/${open._id}/accept`, { hash: open.hash }],
			["live", { with: ada.steamId }],
			["live/example/join", {}],
			["live/example/items", { items: [] }],
			["live/example/ready", { ready: true, rev: 1 }],
			["live/example/confirm", { rev: 1 }],
		] as const) {
			const { data, response } = await post(path, body);
			expect([path, response.status, data.error]).toEqual([path, 403, waits]);
		}
		expect((await post(`offers/${open._id}/decline`, {})).response.status).toBe(
			200
		);
		expect(
			(await post("blocks", { blocked: true, id: ada.steamId })).response.status
		).toBe(200);
		expect(tradeRow(open._id).status).toBe("declined");
	});

	test("is over after the hours in the rules", async () => {
		await rules();
		const open = await offered(ada, ben, [bars(5)], [], "example-session-3");
		signedIn(ben, now);
		advance(24 * HOUR);
		const taken = await post(`offers/${open._id}/accept`, { hash: open.hash });
		expect(taken.response.status).toBe(200);
		signIn(ben);
		expect(
			parseTradeBoard(await (await request(TRADES)).json())?.blockedReason
		).toBeNull();
	});
});

describe("a large or one-sided offer", () => {
	test("waits a day from when it is sent, and its sender is told", async () => {
		await rules();
		const gift = await offered(ada, ben, [bars(40)], [], "example-gift-1");
		expect(gift.waitsUntil).toEqual(later(DAY));
		expect(told(ada).join()).toContain("You can take it back until then.");
		expect(told(ben).join()).toContain("It can be accepted in 24 hours.");
		expect(refused(await accept(ben, gift._id, later(DAY - HOUR)))).toBe(
			"This offer is large or one-sided. You can accept it in 1 hour."
		);
		expect(holdings(ada).bars).toBe(100);
		const done = await accept(ben, gift._id, later(DAY));
		expect(refused(done)).toBeNull();
		expect([holdings(ada).bars, holdings(ben).bars]).toEqual([60, 60]);
		await expectTidy(gift._id);
	});

	test("can be taken back while it waits", async () => {
		await rules();
		const gift = await offered(ada, ben, [bars(40)], [], "example-gift-2");
		await closeOffer(db, ada.steamId, gift._id, "cancel", later(HOUR));
		expect(refused(await accept(ben, gift._id, later(2 * DAY)))).toContain(
			"closed already"
		);
		expect(holdings(ada).bars).toBe(100);
		await expectTidy(gift._id);
	});

	test("that costs who accepts it waits from their first Accept, once", async () => {
		await rules();
		const ask = await offered(ben, ada, [], [bars(50)], "example-ask-1");
		expect(ask.waitsUntil).toBeNull();
		const first = later(HOUR);
		const answer = await accept(ada, ask._id, first);
		expect(isRefusal(answer)).toBe(false);
		expect(tradeRow(ask._id).status).toBe("open");
		expect(tradeRow(ask._id).waitsUntil).toEqual(later(25 * HOUR));
		expect(told(ada).join()).toContain("Accept it again in 24 hours");
		expect(told(ben).join()).toContain("wants to accept your trade offer");
		// Again does not start the wait anew.
		expect(refused(await accept(ada, ask._id, later(2 * HOUR)))).toContain(
			"in 23 hours"
		);
		expect(tradeRow(ask._id).waitsUntil).toEqual(later(25 * HOUR));
		expect(holdings(ada).bars).toBe(100);
		expect(refused(await accept(ada, ask._id, later(25 * HOUR)))).toBeNull();
		expect([holdings(ada).bars, holdings(ben).bars]).toEqual([50, 70]);
		await expectTidy(ask._id);
	});

	test("small gifts to one merc add up in a day, then wait like a large one", async () => {
		await rules();
		const one = await offered(ada, ben, [bars(30)], [], "example-small-1");
		const two = await offered(ada, cal, [bars(30)], [], "example-small-2");
		expect(refused(await accept(ben, one._id, now))).toBeNull();
		const waits = await accept(cal, two._id, now);
		expect(isRefusal(waits)).toBe(false);
		expect(tradeRow(two._id).status).toBe("open");
		expect(tradeRow(two._id).waitsUntil).toEqual(later(DAY));
		expect(holdings(ada).bars).toBe(70);
		expect(refused(await accept(cal, two._id, later(DAY)))).toBeNull();
		expect(holdings(ada).bars).toBe(40);
	});

	test("that cannot be made is refused at once, without a wait", async () => {
		await rules();
		// Ben has 20 bars. Ada may ask for 50: she is not told what he has.
		const ask = await offered(ada, ben, [], [bars(50)], "example-short-1");
		expect(refused(await accept(ben, ask._id, now))).toBe(
			"You do not have Australium bars free to trade."
		);
		expect(tradeRow(ask._id).waitsUntil).toBeNull();
		expect(told(ada).join()).not.toContain("wants to accept");
		expect(told(ben).join()).not.toContain("Accept it again");
	});

	test("does not wait for one merc when the other cannot pay", async () => {
		await rules();
		const one = await offered(ada, ben, [bars(30)], [], "example-short-2");
		expect(refused(await accept(ben, one._id, now))).toBeNull();
		// Ada passes what a merc gives away in a day, and Cal has only 50 bars.
		const two = await offered(
			ada,
			cal,
			[bars(70)],
			[bars(55)],
			"example-short-3"
		);
		expect(refused(await accept(cal, two._id, now))).toBe(
			"You do not have Australium bars free to trade."
		);
		expect(tradeRow(two._id).waitsUntil).toBeNull();
		expect(told(ada).join()).not.toContain("wants to accept");
	});

	test("an even swap does not wait", async () => {
		await rules();
		const swap = await offered(
			ada,
			ben,
			[bars(20)],
			[bars(10)],
			"example-even-1"
		);
		expect(refused(await accept(ben, swap._id, now))).toBeNull();
	});

	test("is not made at the counter, where nobody can wait", async () => {
		await rules();
		await markOnline(db, ben.steamId, now, () => Promise.resolve(ben.name));
		const live = await startLive(db, ada.steamId, ben.steamId, now);
		if (isRefusal(live)) {
			throw new Error(live.error);
		}
		await joinLive(db, ben.steamId, live._id, now);
		await putItems(db, ada.steamId, live._id, [bars(40)], now);
		const { rev } = tradeRow(live._id);
		const at = later(5000);
		const ready = await setReady(db, ben.steamId, live._id, true, rev, at);
		expect(ready?.refused?.error).toBe(
			"This trade is large or one-sided. Send it as a trade offer instead."
		);
	});
});
