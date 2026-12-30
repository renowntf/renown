import { describe, expect, test } from "bun:test";
import { parseAdminTrades, type TradeRules } from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	database,
	request,
	signIn,
	type TestMerc,
} from "./chat-routes-harness";
import {
	acceptOffer,
	BIG,
	bars,
	closeOffer,
	createOffer,
	db,
	draft,
	expectTidy,
	heads,
	holdings,
	isRefusal,
	KIT_RULES,
	later,
	now,
	OPEN_OFFERS_MAX,
	offered,
	refused,
	saveTradeRules,
	seedMerc,
	startOver,
	sweepTrades,
	tradeRow,
	useTrades,
	walletOf,
} from "./test-helpers/trade-kit";

const { INVITES_AN_HOUR, INVITES_TO_ONE, leaveLive, startLive } = await import(
	"./trading/live-trade"
);
const { CHANGES_AN_HOUR, putItems } = await import("./trading/live-table");
const { markOnline } = await import("./trading/presence");
const { tradeBoard, tradePartners } = await import("./trading/board");
const { giveCountBack, takeCount } = await import("./trading/trade-counts");

// How often and how much: every limit holds for requests sent together.
// Example data only.

useTrades();

const TRADES = "/api/renown/trades";
const HOUR = 3_600_000;
const STAFF = { id: "example-admin", name: "Example Admin" };
const rules = (change: Partial<TradeRules>) =>
	saveTradeRules(db, { ...KIT_RULES, ...change }, STAFF, now);
const online = (merc: TestMerc, at = now) =>
	markOnline(db, merc.steamId, at, () => Promise.resolve(merc.name));
const made = (results: readonly unknown[]) =>
	results.filter((result) => !isRefusal(result)).length;

describe("offers", () => {
	const send = (n: number, at = now) =>
		createOffer(
			db,
			ada.steamId,
			draft(ben, [bars(1)], [], `example-many-${n}`),
			at
		);

	test("sent together, no more are open than one can have", async () => {
		const results = await Promise.all(
			Array.from({ length: OPEN_OFFERS_MAX + 4 }, (_, n) => send(n))
		);
		expect(made(results)).toBe(OPEN_OFFERS_MAX);
		const open = database
			.documents("renown_trades")
			.filter((trade) => trade.status === "open");
		expect(open).toHaveLength(OPEN_OFFERS_MAX);
		expect(walletOf(ada).holds).toHaveLength(OPEN_OFFERS_MAX);
	});

	test("have a most in an hour, also when each is taken back", async () => {
		let sent = 0;
		for (let n = 0; n < 45; n++) {
			const offer = await send(n);
			if (!offer || isRefusal(offer)) {
				expect(refused(offer)).toBe(
					"You sent a lot of offers. Wait a while before the next one."
				);
				continue;
			}
			sent += 1;
			await closeOffer(db, ada.steamId, offer._id, "cancel", now);
		}
		expect(sent).toBe(40);
		expect(isRefusal(await send(99, later(HOUR)))).toBe(false);
	});

	test("that are open are all on the board, however many closed since", async () => {
		const open = await send(0);
		if (!open || isRefusal(open)) {
			throw new Error("No offer was made");
		}
		const closed = (n: number, closedAt: Date) => ({
			...tradeRow(open._id),
			_id: `o_closed${n}`,
			closedAt,
			createdAt: later(n + 1),
			status: "cancelled",
		});
		const seedClosed = (many: number) =>
			database.seed("renown_trades", [
				{ ...tradeRow(open._id) },
				...Array.from({ length: many }, (_, n) =>
					closed(n, later(-(n + 1) * 1000))
				),
				closed(999, later(-31 * 24 * HOUR)),
			]);
		for (const [many, cut] of [
			[100, false],
			[101, true],
		] as const) {
			seedClosed(many);
			const board = await tradeBoard(db, ada.steamId, now);
			const ids = board.offers.map(({ id }) => id);
			expect(ids).toHaveLength(101);
			expect(ids).toContain(open._id);
			expect(ids).not.toContain("o_closed100");
			expect(ids).not.toContain("o_closed999");
			expect(board.historyCut).toBe(cut);
		}
	});

	test("one that was refused does not count", async () => {
		for (let n = 0; n < 45; n++) {
			const gone = await createOffer(
				db,
				ada.steamId,
				draft(ben, [bars(101)], [], `example-short-${n}`),
				now
			);
			expect(isRefusal(gone)).toBe(true);
		}
		expect(isRefusal(await send(1))).toBe(false);
	});
});

test("a count holds for calls made together, and starts anew each hour", async () => {
	const take = (at: Date) => takeCount(db, "example", 5, at);
	const taken = await Promise.all(Array.from({ length: 30 }, () => take(now)));
	expect(taken.filter(Boolean)).toHaveLength(5);
	await giveCountBack(db, "example", now);
	expect([await take(now), await take(now)]).toEqual([true, false]);
	expect(await take(later(HOUR))).toBe(true);
});

describe("invites", () => {
	/** Ada asks and leaves again, `n` turns of 11 seconds in. */
	async function ask(partner: TestMerc, n: number) {
		const at = later(n * 11_000);
		await online(partner, at);
		const live = await startLive(db, ada.steamId, partner.steamId, at);
		if (!isRefusal(live)) {
			await leaveLive(db, ada.steamId, live._id, at);
		}
		return live;
	}

	test("to one merc have a most in an hour, and tell them no more", async () => {
		const results: unknown[] = [];
		for (let n = 0; n < INVITES_TO_ONE + 3; n++) {
			results.push(await ask(ben, n));
		}
		expect(made(results)).toBe(INVITES_TO_ONE);
		expect(refused(results.at(-1))).toBe(
			`You asked ${ben.name} a few times already. Send a trade offer instead.`
		);
		expect(
			database
				.documents("renown_notifications")
				.filter((row) => row.steamId === ben.steamId).length
		).toBeLessThanOrEqual(INVITES_TO_ONE);
		// Somebody else can still be asked.
		expect(isRefusal(await ask(cal, 20))).toBe(false);
	});

	test("have a most in all", async () => {
		for (let n = 0; n < INVITES_AN_HOUR - 1; n++) {
			expect(await takeCount(db, `live:${ada.steamId}`, 999, now)).toBe(true);
		}
		expect(isRefusal(await ask(ben, 1))).toBe(false);
		expect(refused(await ask(cal, 2))).toBe(
			"You sent a lot of invites. Wait a while before the next one."
		);
	});
});

test("the items of one side change only so often in an hour", async () => {
	await online(ben);
	const live = await startLive(db, ada.steamId, ben.steamId, now);
	if (isRefusal(live)) {
		throw new Error(live.error);
	}
	for (let n = 0; n < CHANGES_AN_HOUR; n++) {
		await takeCount(db, `items:${ada.steamId}`, 999, now);
	}
	const answer = await putItems(db, ada.steamId, live._id, [bars(1)], now);
	expect(answer?.refused?.status).toBe(429);
	expect(tradeRow(live._id).aGives).toEqual([]);
	const next = await putItems(
		db,
		ada.steamId,
		live._id,
		[bars(1)],
		later(HOUR - 1)
	);
	expect(next?.refused?.status).toBe(429);
});

describe("bars a merc gets in a day", () => {
	const accept = (merc: TestMerc, id: string, at = now) =>
		acceptOffer(db, merc.steamId, id, tradeRow(id).hash, at);

	test("have a most, from however many mercs, also at the same moment", async () => {
		startOver();
		seedMerc(ada, { bars: 100 });
		seedMerc(ben, { bars: 20 });
		// Enough for an offer that stays open and the ones after it.
		seedMerc(cal, { bars: 100 });
		await rules({ dailyBarsIn: 60 });
		const first = await offered(ada, ben, [bars(40)], [], "example-in-1");
		const second = await offered(cal, ben, [bars(40)], [], "example-in-2");
		await Promise.all([accept(ben, first._id), accept(ben, second._id)]);
		await sweepTrades(db, now);
		expect(holdings(ben).bars).toBe(60);
		expect(walletOf(ben).tradeDay?.barsIn).toBe(40);
		const left = [first, second].find(
			({ _id }) => tradeRow(_id).status !== "accepted"
		);
		if (!left) {
			throw new Error("Both went through");
		}
		await expectTidy(left._id);
		const small = await offered(cal, ben, [bars(20)], [], "example-in-3");
		expect(refused(await accept(ben, small._id))).toBeNull();
		const over = await offered(cal, ben, [bars(1)], [], "example-in-4");
		expect(refused(await accept(ben, over._id))).toContain(
			"all the bars you can for today"
		);
		// The next day counts anew.
		expect(refused(await accept(ben, over._id, later(24 * HOUR)))).toBeNull();
	});

	test("count for who sends the offer too", async () => {
		await rules({ dailyBarsIn: 30 });
		const ask = await offered(ben, ada, [], [bars(30)], "example-in-5");
		expect(refused(await accept(ada, ask._id))).toBeNull();
		const more = await offered(ben, cal, [], [bars(1)], "example-in-6");
		expect(refused(await accept(cal, more._id))).toContain(ben.name);
		expect(holdings(cal).bars).toBe(50);
	});
});

test("staff see which trades were one-sided", async () => {
	startOver();
	seedMerc(ada, { bars: 100, heads: { [BIG]: 2 } });
	seedMerc(ben, { bars: 100 });
	seedMerc(cal);
	const gift = await offered(ada, ben, [bars(40)], [], "example-gap-1");
	const even = await offered(ada, ben, [bars(20)], [bars(20)], "example-gap-2");
	const small = await offered(ada, ben, [heads(BIG, 1)], [], "example-gap-3");
	signIn(admin, "admin");
	const answer = await request("/api/renown/admin/trades");
	const seen = new Map(
		parseAdminTrades(await answer.json())?.trades.map((trade) => [
			trade.id,
			trade.oneSided,
		])
	);
	expect(seen.get(gift._id)).toBe(true);
	expect(seen.get(even._id)).toBe(false);
	expect(seen.get(small._id)).toBe(false);
});

describe("looking mercs up", () => {
	test("has a most in a minute, for the search and the backpacks together", async () => {
		signIn(ada);
		const paths = [
			`${TRADES}/partners?q=example`,
			`${TRADES}/inventory/${ben.steamId}`,
		];
		for (let n = 0; n < 30; n++) {
			expect((await request(paths[n % 2] ?? TRADES)).status).toBe(200);
		}
		for (const path of paths) {
			const more = await request(path);
			expect(more.status).toBe(429);
			expect(Number(more.headers.get("retry-after"))).toBeGreaterThan(0);
		}
		// The board and other mercs go on.
		expect((await request(TRADES)).status).toBe(200);
		signIn(ben);
		expect((await request(paths[0] ?? TRADES)).status).toBe(200);
		signIn(ada);
		advance(61_000);
		expect((await request(paths[0] ?? TRADES)).status).toBe(200);
	});

	test("finds names by how they start, and nothing by a pattern", async () => {
		await online(ben);
		await online(cal);
		const found = async (query: string) =>
			(await tradePartners(db, ada.steamId, query, now)).map(({ id }) => id);
		expect(await found("Example G")).toEqual([ben.steamId]);
		expect((await found("example")).sort()).toEqual([ben.steamId, cal.steamId]);
		for (const query of ["Gray", "xample", ".*", "^ex", "e", "(", "ex.mple"]) {
			expect([query, await found(query)]).toEqual([query, []]);
		}
		expect(await found(cal.steamId)).toEqual([cal.steamId]);
	});
});
