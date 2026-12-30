import { describe, expect, test } from "bun:test";
import {
	type AdminTradeReports,
	parseAdminOverview,
	parseTradeReports,
	parseTradeWords,
	TRADE_BLOCKS_MAX,
	type TradeStack,
} from "@renown/game-data";

import {
	ada,
	admin,
	ben,
	cal,
	database,
	mod,
	request,
	send,
	signIn,
	type TestMerc,
} from "./chat-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";
import { addRow } from "./test-helpers/staff-session";
import {
	bars,
	createOffer,
	db,
	draft,
	FRAME,
	HAT,
	isRefusal,
	item,
	later,
	now,
	offered,
	refused,
	THIRD,
	tradeRow,
	useTrades,
} from "./test-helpers/trade-kit";

const { joinLive, startLive } = await import("./trading/live-trade");
const { CHAT_LINES_MAX, putItems, sayLive } = await import(
	"./trading/live-table"
);
const { markOnline } = await import("./trading/presence");
const { blockMerc } = await import("./trading/block-merc");
const { partnerGoods, tradeBoard, tradePartners } = await import(
	"./trading/board"
);

// What mercs write to each other in a trade, who they keep away, and what
// staff read of it. Example data only.

useTrades();

const TRADES = "/api/renown/trades";
const STAFF = "/api/renown/admin/trades";
const post = (path: string, body: unknown = {}) =>
	send("POST", path, body, { origin: TEST_ORIGIN });

const online = (merc: TestMerc) =>
	markOnline(db, merc.steamId, now, () => Promise.resolve(merc.name));

async function counter(): Promise<string> {
	await online(ben);
	const started = await startLive(db, ada.steamId, ben.steamId, now);
	if (isRefusal(started)) {
		throw new Error(started.error);
	}
	await joinLive(db, ben.steamId, started._id, now);
	return started._id;
}

const mute = (merc: TestMerc, until: Date | null) =>
	addRow("renown_chat_mutes", {
		_id: merc.steamId,
		at: now,
		by: { id: mod.steamId, name: mod.name },
		byRole: "mod",
		name: merc.name,
		reason: "Example",
		until,
	});

let press = 0;
const write = (from: TestMerc, to: TestMerc, message: string) => {
	press += 1;
	return createOffer(
		db,
		from.steamId,
		{ ...draft(to, [bars(1)], [], `example-write-${press}`), message },
		now
	);
};
const bodies = (merc: TestMerc) =>
	database
		.documents("renown_notifications")
		.filter((row) => row.steamId === merc.steamId)
		.map((row) => String(row.body));

describe("the words of a trade", () => {
	test("a muted or banned merc writes none, and still trades without", async () => {
		const id = await counter();
		for (const [until, words] of [
			[later(3_600_000), "muted"],
			[null, "banned from chat"],
		] as const) {
			database.seed("renown_chat_mutes", []);
			mute(ada, until);
			const offer = await write(ada, ben, "Look at this");
			expect(isRefusal(offer) && offer.status).toBe(403);
			expect(refused(offer)).toContain(words);
			const said = await sayLive(db, ada.steamId, id, "Look at this", now);
			expect(said?.refused?.error).toContain(words);
			expect(isRefusal(await write(ada, ben, ""))).toBe(false);
		}
		expect(tradeRow(id).live?.chat).toEqual([]);
		expect(bodies(ben).join()).not.toContain("Look at this");
		// Once the time is over they write again.
		database.seed("renown_chat_mutes", []);
		mute(ada, later(-1));
		expect(isRefusal(await write(ada, ben, "Look at this"))).toBe(false);
	});

	test("only what can be seen is kept, in the order it is written", async () => {
		const id = await counter();
		const raw =
			"Fa\u200bir\u202e tr\u2066ade\u2069\u00ad\ufeff\n\u0007 \u3164ok\u{e0041}?";
		const offer = await write(ada, ben, raw);
		expect(!isRefusal(offer) && offer?.message).toBe("Fair trade ok?");
		expect(bodies(ben).join()).toContain('"Fair trade ok?"');
		await sayLive(db, ada.steamId, id, raw, now);
		expect(tradeRow(id).live?.chat.map(({ text }) => text)).toEqual([
			"Fair trade ok?",
		]);
		const nothing = await write(ada, ben, "\u200b\u202e\u3164");
		expect(!isRefusal(nothing) && nothing?.message).toBe("");
		const empty = await sayLive(db, ada.steamId, id, "\u200b\u202e", now);
		expect(empty?.refused?.status).toBe(400);
	});

	test("words live chat masks are masked here too", async () => {
		const id = await counter();
		const offer = await write(ada, ben, "you r3tard, take it");
		expect(!isRefusal(offer) && offer?.message).toBe("you ******, take it");
		expect(bodies(ben).join()).not.toContain("r3tard");
		await sayLive(db, ada.steamId, id, "you r\u200b3tard", now);
		expect(tradeRow(id).live?.chat[0]?.text).toBe("you ******");
	});

	test("every line said stays, however often the items change", async () => {
		const id = await counter();
		await sayLive(db, ada.steamId, id, "The first line", now);
		for (let n = 1; n <= 120; n++) {
			await putItems(db, ada.steamId, id, [bars((n % 2) + 1)], later(n));
		}
		let at = 0;
		for (let n = 1; n < CHAT_LINES_MAX; n++) {
			at += 3000;
			const said = await sayLive(db, ada.steamId, id, `Line ${n}`, later(at));
			expect(said?.refused).toBeNull();
		}
		const over = await sayLive(db, ada.steamId, id, "More", later(at + 3000));
		expect(over?.refused?.status).toBe(429);
		// The other merc has their own count.
		const other = await sayLive(db, ben.steamId, id, "Hello", later(at + 3000));
		expect(other?.refused).toBeNull();
		const { live } = tradeRow(id);
		expect(live?.chat).toHaveLength(CHAT_LINES_MAX + 1);
		expect(live?.chat[0]?.text).toBe("The first line");
		expect(live?.system?.length).toBeLessThanOrEqual(50);
		expect(live?.chat.every(({ by }) => by !== null)).toBe(true);
	});
});

describe("a merc somebody blocked", () => {
	const block = (by: TestMerc, other: TestMerc, on = true) =>
		blockMerc(db, by.steamId, other.steamId, on, now);

	test("sends no offer and no invite, and is not told why", async () => {
		await online(ada);
		await online(ben);
		expect(await block(ben, ada)).toBeNull();
		const cannot = `${ben.name} cannot trade right now.`;
		expect(refused(await write(ada, ben, "Hello"))).toBe(cannot);
		expect(refused(await startLive(db, ada.steamId, ben.steamId, now))).toBe(
			cannot
		);
		const mine = `You blocked ${ada.name}. Unblock them first.`;
		expect(refused(await write(ben, ada, "Hello"))).toBe(mine);
		expect(refused(await startLive(db, ben.steamId, ada.steamId, now))).toBe(
			mine
		);
		expect(bodies(ben)).toEqual([]);
		const board = await tradeBoard(db, ben.steamId, now);
		expect(board.blocks.map(({ id }) => id)).toEqual([ada.steamId]);
		expect(await block(ben, ada, false)).toBeNull();
		expect(isRefusal(await write(ada, ben, "Hello"))).toBe(false);
	});

	test("loses what is open between the two, and finds neither the other", async () => {
		const sent = await offered(ada, ben, [bars(5)], [], "example-block-1");
		const asked = await offered(ben, ada, [bars(5)], [], "example-block-2");
		const other = await offered(cal, ben, [bars(5)], [], "example-block-3");
		const live = await counter();
		await block(ben, ada);
		expect(tradeRow(sent._id).status).toBe("declined");
		expect(tradeRow(asked._id).status).toBe("cancelled");
		expect(tradeRow(live).status).toBe("cancelled");
		expect(tradeRow(other._id).status).toBe("open");
		await online(ada);
		for (const [by, about] of [
			[ada, ben],
			[ben, ada],
		] as const) {
			const found = await tradePartners(db, by.steamId, about.steamId, now);
			expect(found).toEqual([]);
			const named = await tradePartners(db, by.steamId, "example", now);
			expect(named.map(({ id }) => id)).not.toContain(about.steamId);
			const goods = await partnerGoods(db, by.steamId, about.steamId, now);
			expect(goods.hidden).toBe(true);
			expect(goods.items.map(({ itemId }) => itemId)).toEqual(["bars"]);
		}
	});

	test("is somebody else, on a list with a most", async () => {
		expect((await block(ada, ada))?.status).toBe(400);
		addRow("renown_trade_choices", {
			_id: ada.steamId,
			blocked: Array.from({ length: TRADE_BLOCKS_MAX }, (_, n) => `x${n}`),
			updatedAt: now,
		});
		expect((await block(ada, ben))?.error).toContain("list is full");
		expect(isRefusal(await write(ben, ada, "Hello"))).toBe(false);
	});
});

test("a private backpack shows nothing and can still get offers", async () => {
	signIn(ben);
	const seen = async (merc: TestMerc) => {
		signIn(merc);
		const answer = await request(`${TRADES}/inventory/${ben.steamId}`);
		return (await answer.json()) as {
			hidden: boolean;
			items: { itemId: string }[];
		};
	};
	expect((await seen(ada)).items.length).toBeGreaterThan(1);
	signIn(ben);
	const hide = (hidesGoods: unknown) =>
		post(`${TRADES}/choices`, { hidesGoods });
	expect((await hide("yes")).response.status).toBe(400);
	expect((await hide(true)).response.status).toBe(200);
	const hidden = await seen(ada);
	expect(hidden.hidden).toBe(true);
	expect(hidden.items.map(({ itemId }) => itemId)).toEqual(["bars"]);
	// The answer to a guess tells nothing either.
	const words = async (itemId: string) =>
		refused(
			await createOffer(
				db,
				ada.steamId,
				draft(ben, [bars(1)], [{ count: 1, itemId }], `example-ask-${itemId}`),
				now
			)
		);
	const about = await words(item(HAT).itemId);
	expect(about).toContain("keeps their backpack private");
	expect(await words(item(FRAME).itemId)).toBe(about);
	// Nor does a counter offer, past what Ben's own offer shows.
	const theirs = await offered(ben, ada, [bars(5)], [], "example-private-1");
	const answer = (get: TradeStack[], key: string) =>
		createOffer(
			db,
			ada.steamId,
			{ ...draft(ben, [bars(1)], get, key), counterOf: theirs._id },
			now
		);
	expect(refused(await answer([item(HAT)], "example-private-2"))).toBe(about);
	expect(isRefusal(await answer([bars(6)], "example-private-3"))).toBe(false);
	expect(isRefusal(await write(ada, ben, "Hello"))).toBe(false);
	signIn(ben);
	expect((await hide(false)).response.status).toBe(200);
	expect((await seen(ada)).hidden).toBe(false);
});

describe("putting items down at the counter", () => {
	const hide = (merc: TestMerc) =>
		addRow("renown_trade_choices", {
			_id: merc.steamId,
			hidesGoods: true,
			updatedAt: now,
		});
	/** Ada's invite, which Ben has not answered. */
	async function invited(): Promise<string> {
		await online(ben);
		const started = await startLive(db, ada.steamId, ben.steamId, now);
		if (isRefusal(started)) {
			throw new Error(started.error);
		}
		return started._id;
	}
	const put = async (id: string, stacks: TradeStack[]) =>
		(await putItems(db, ada.steamId, id, stacks, now))?.refused?.error ?? null;

	test("tells nothing of the other merc for an item one does not have", async () => {
		const id = await invited();
		// Ben has the frame and not the third item. Ada has neither.
		const frame = await put(id, [item(FRAME)]);
		const third = await put(id, [item(THIRD)]);
		expect(frame).not.toBeNull();
		expect(frame).not.toContain(ben.name);
		expect(frame?.replace(FRAME.name, "")).toBe(third?.replace(THIRD.name, ""));
		// The same words when Ben keeps the backpack private.
		hide(ben);
		expect(await put(id, [item(FRAME)])).toBe(frame);
		expect(await put(id, [item(THIRD)])).toBe(third);
		expect(tradeRow(id).aGives).toEqual([]);
	});

	test("nor does an offer", async () => {
		const words = async (give: TradeStack) =>
			refused(
				await createOffer(
					db,
					ada.steamId,
					draft(ben, [give], [], `example-give-${give.itemId}`),
					now
				)
			);
		const frame = await words(item(FRAME));
		expect(frame).not.toBeNull();
		expect(frame).not.toContain(ben.name);
		expect(frame?.replace(FRAME.name, "")).toBe(
			(await words(item(THIRD)))?.replace(THIRD.name, "")
		);
	});

	test("says that the other has an item, unless that is private", async () => {
		database.seed(
			"renown_cosmetics",
			database
				.documents("renown_cosmetics")
				.map((wallet) =>
					wallet._id === ben.steamId
						? { ...wallet, owned: [FRAME.id, HAT.id] }
						: wallet
				)
		);
		const id = await invited();
		expect(await put(id, [item(HAT)])).toContain(ben.name);
		expect(tradeRow(id).aGives).toEqual([]);
		hide(ben);
		expect(await put(id, [item(HAT)])).toBeNull();
		expect(tradeRow(id).aGives).toEqual([item(HAT)]);
	});
});

describe("a report", () => {
	const report = (id: string, more: Record<string, unknown> = {}) =>
		post(`${TRADES}/reports`, { id, reason: "abuse", ...more });

	/** Ada wrote an offer and a line; Ben reported the live trade. */
	async function reported(): Promise<string> {
		const id = await counter();
		await sayLive(db, ada.steamId, id, "An example of bad words", now);
		await sayLive(db, ben.steamId, id, "Please stop", now);
		signIn(ben);
		const sent = await report(id, { note: "This\u202e one" });
		expect(sent.response.status).toBe(200);
		return id;
	}

	test("is for the two of a trade, about words the other one wrote", async () => {
		const quiet = await write(ada, ben, "");
		const loud = await write(ada, ben, "An example");
		if (isRefusal(quiet) || isRefusal(loud) || !quiet || !loud) {
			throw new Error("No offers");
		}
		signIn(cal);
		expect((await report(loud._id)).response.status).toBe(404);
		signIn(ben);
		expect((await report("o_nothing")).response.status).toBe(404);
		expect((await report(quiet._id)).data.error).toBe(
			"The other merc wrote nothing here."
		);
		expect((await report(loud._id, { reason: "x" })).response.status).toBe(400);
		expect((await report(loud._id)).response.status).toBe(200);
		signIn(ada);
		expect((await report(loud._id)).response.status).toBe(409);
		expect(database.documents("renown_trade_reports")).toHaveLength(1);
	});

	test("shows staff the words, also after the trade is gone, and logs who read", async () => {
		const id = await reported();
		database.seed("renown_trades", []);
		signIn(mod, "mod");
		const list = parseTradeReports(
			await (await request(`${STAFF}/reports`)).json()
		)?.reports;
		expect(list).toHaveLength(1);
		expect(list?.[0]).toMatchObject({
			about: { id: ada.steamId, name: ada.name },
			by: { id: ben.steamId, name: ben.name },
			note: "This one",
			reason: "abuse",
			tradeId: id,
		});
		expect(JSON.stringify(list)).not.toContain("bad words");
		expect(database.documents("renown_trade_views")).toHaveLength(0);
		const path = `${STAFF}/reports/${encodeURIComponent(list?.[0]?.id ?? "")}`;
		const read = await post(`${path}/words`);
		expect(parseTradeWords(read.data)?.lines).toMatchObject([
			{ by: ada.name, text: "An example of bad words" },
			{ by: ben.name, text: "Please stop" },
		]);
		const views = database.documents("renown_trade_views");
		expect(views).toHaveLength(1);
		expect(views[0]).toMatchObject({ reportId: list?.[0]?.id, tradeId: id });
		expect(JSON.stringify(views[0]?.by)).toContain(mod.name);
		expect((await post(`${path}/close`)).response.status).toBe(200);
		expect(
			parseTradeReports(await (await request(`${STAFF}/reports`)).json())
		).toEqual({ next: null, reports: [] });
		// Closed again by another: the staff log keeps who closed it first.
		signIn(admin, "admin");
		expect((await post(`${path}/close`)).response.status).toBe(200);
		const overview = parseAdminOverview(
			await (await request("/api/renown/admin/overview")).json()
		);
		expect(overview?.desk).toMatchObject([
			{ by: mod.name, label: "Closed a trade report", target: ada.name },
		]);
		expect(Number.isNaN(Date.parse(overview?.desk[0]?.at ?? ""))).toBe(false);
		expect((await post(`${STAFF}/reports/none/words`)).response.status).toBe(
			404
		);
	});

	test("is reached by staff however many wait behind the newest", async () => {
		// Two at each moment, so a page can end between them.
		const rows = Array.from({ length: 121 }, (_, n) => ({
			_id: `o_${1000 + n}:${ben.steamId}`,
			about: ada.steamId,
			at: new Date(now.getTime() + Math.floor(n / 2) * 1000),
			by: ben.steamId,
			note: "",
			reason: "abuse",
			status: "open",
			tradeId: `o_${1000 + n}`,
		}));
		database.seed("renown_trade_reports", rows);
		signIn(mod, "mod");
		const seen: string[] = [];
		let next: string | null = "";
		while (next !== null && seen.length <= rows.length) {
			const path = `${STAFF}/reports?after=${encodeURIComponent(next)}`;
			const page: AdminTradeReports | null = parseTradeReports(
				await (await request(path)).json()
			);
			seen.push(...(page?.reports ?? []).map((each) => each.id));
			next = page?.next ?? null;
		}
		expect(seen).toEqual(rows.map((row) => row._id).reverse());
	});

	test("is not for mercs to read, and staff see no words without one", async () => {
		await reported();
		signIn(ada);
		expect((await request(`${STAFF}/reports`)).status).toBe(403);
		expect((await post(`${STAFF}/reports/x/words`)).response.status).toBe(403);
		expect((await post(`${STAFF}/reports/x/close`)).response.status).toBe(403);
		signIn(admin, "admin");
		expect(await (await request(STAFF)).text()).not.toContain("bad words");
	});

	test("has a most in a minute", async () => {
		const id = await reported();
		signIn(ben);
		for (let n = 2; n <= 5; n++) {
			expect((await report(id)).response.status).toBe(200);
		}
		expect((await report(id)).response.status).toBe(429);
		expect(database.documents("renown_trade_reports")).toHaveLength(1);
	});
});
