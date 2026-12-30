import { describe, expect, test } from "bun:test";
import {
	DEFAULT_TRADE_RULES,
	parseAccountHistory,
	parseAdminTrades,
	parseTradeBoard,
	parseTradeOffer,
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
} from "./chat-routes-harness";
import { testEnv } from "./renown-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";
import { signInStaff } from "./test-helpers/staff-session";
import {
	ADA_GIVES,
	AFTER,
	BEFORE,
	BEN_GIVES,
	both,
	expectTidy,
	FRAME,
	HAT,
	KIT_RULES,
	useTrades,
} from "./test-helpers/trade-kit";

// The trade routes: who may ask what, and nothing at all while trading is
// switched off. Example data only.

useTrades();

const TRADES = "/api/renown/trades";
const STAFF = "/api/renown/admin/trades";
const SITE = { origin: TEST_ORIGIN };

const post = (path: string, body: unknown = {}, headers = SITE) =>
	send("POST", path, body, headers);

const deal = {
	counterOf: null,
	get: BEN_GIVES,
	give: ADA_GIVES,
	key: "example-press-1",
	message: "Fair?",
	to: ben.steamId,
};

/** Ada's offer to Ben, over the API. */
async function sent() {
	signIn(ada);
	const { data, response } = await post(`${TRADES}/offers`, deal);
	expect(response.status).toBe(200);
	const offer = parseTradeOffer(data.offer);
	if (!offer) {
		throw new Error("No offer came back");
	}
	return offer;
}

async function traded() {
	const offer = await sent();
	signIn(ben);
	const { response } = await post(`${TRADES}/offers/${offer.id}/accept`, {
		hash: offer.hash,
	});
	expect(response.status).toBe(200);
	return offer;
}

describe("switched on for staff only", () => {
	/** Ada is an admin and Ben a mod; Cal stays a merc. */
	const staffTry = () => {
		testEnv.RENOWN_TRADING = "staff";
		const roles = new Map([
			[ada.id, "admin"],
			[ben.id, "mod"],
		]);
		database.seed(
			"user",
			database
				.documents("user")
				.map((user) => ({ ...user, role: roles.get(String(user._id)) }))
		);
	};

	test("a guest and a merc find nothing, whatever they send", async () => {
		staffTry();
		const big = { reason: "a".repeat(40_000) };
		for (const merc of [null, cal]) {
			signIn(merc);
			for (const path of [TRADES, `${TRADES}/live/x`, STAFF]) {
				expect([path, (await request(path)).status]).toEqual([path, 404]);
			}
			for (const [path, body] of [
				[`${TRADES}/offers`, deal],
				[`${TRADES}/offers`, big],
				[`${TRADES}/choices`, {}],
				[`${STAFF}/rules`, big],
				[`${STAFF}/reports/x/words`, {}],
			] as const) {
				const { response } = await post(path, body);
				expect([path, response.status]).toEqual([path, 404]);
			}
			const plain = await request(`${TRADES}/offers`, {
				body: "x",
				headers: SITE,
				method: "POST",
			});
			expect(plain.status).toBe(404);
		}
	});

	test("staff need their second step first", async () => {
		staffTry();
		signInStaff("admin");
		expect((await request(TRADES)).status).toBe(403);
		expect((await post(`${TRADES}/offers`, deal)).response.status).toBe(403);
		signInStaff("admin", new Date());
		expect((await request(TRADES)).status).toBe(200);
	});

	test("staff trade with staff, and with nobody else", async () => {
		staffTry();
		signIn(ada, "admin");
		const cannot = `${cal.name} cannot trade right now.`;
		const outside = await post(`${TRADES}/offers`, {
			...deal,
			get: [],
			to: cal.steamId,
		});
		expect(outside.data.error).toBe(cannot);
		const invite = await post(`${TRADES}/live`, { with: cal.steamId });
		expect(invite.data.error).toBe(cannot);
		expect(database.documents("renown_notifications")).toEqual([]);
		const { data, response } = await post(`${TRADES}/offers`, deal);
		expect(response.status).toBe(200);
		const offer = parseTradeOffer(data.offer);
		const accept = `${TRADES}/offers/${offer?.id}/accept`;
		signIn(ben);
		expect((await post(accept, { hash: offer?.hash })).response.status).toBe(
			404
		);
		signIn(ben, "mod");
		expect((await post(accept, { hash: offer?.hash })).response.status).toBe(
			200
		);
		expect(both()).toEqual(AFTER);
	});
});

describe("switched off", () => {
	const READS = [
		TRADES,
		`${TRADES}/partners?q=a`,
		`${TRADES}/inventory/${ben.steamId}`,
		`${TRADES}/live/example?rev=0`,
	];
	const WRITES = [
		"offers",
		"offers/example/accept",
		"offers/example/cancel",
		"offers/example/decline",
		"live",
		...["chat", "confirm", "items", "join", "leave", "ready"].map(
			(step) => `live/example/${step}`
		),
		"blocks",
		"choices",
		"reports",
	].map((path) => `${TRADES}/${path}`);

	test("every route answers 404 to a merc, signed in or not", async () => {
		testEnv.RENOWN_TRADING = "off";
		for (const merc of [ada, null]) {
			signIn(merc);
			for (const path of READS) {
				expect([path, (await request(path)).status]).toEqual([path, 404]);
			}
			for (const path of WRITES) {
				const { response } = await post(path);
				expect([path, response.status]).toEqual([path, 404]);
			}
		}
	});

	test("the staff routes too, whoever asks and however much they send", async () => {
		testEnv.RENOWN_TRADING = "off";
		const askers = [
			() => signIn(null),
			() => signIn(ada),
			() => signIn(mod, "mod"),
			() => signIn(admin, "admin"),
		];
		const big = { reason: "a".repeat(40_000) };
		for (const asker of askers) {
			asker();
			for (const path of [STAFF, `${STAFF}/reports`]) {
				expect([path, (await request(path)).status]).toEqual([path, 404]);
			}
			for (const [path, body] of [
				[`${STAFF}/rules`, DEFAULT_TRADE_RULES],
				[`${STAFF}/rules`, big],
				[`${STAFF}/x/reverse`, { reason: "Example" }],
				[`${STAFF}/x/reverse`, big],
				[`${STAFF}/reports/x/words`, {}],
				[`${STAFF}/reports/x/close`, {}],
				[`${TRADES}/offers`, big],
			] as const) {
				const { response } = await post(path, body);
				expect([path, response.status]).toEqual([path, 404]);
			}
		}
	});
});

describe("an offer over the API", () => {
	test("is seen by both, taken once, and told in the account history", async () => {
		const offer = await sent();
		expect(offer.yourItems).toHaveLength(ADA_GIVES.length);
		signIn(ben);
		const board = parseTradeBoard(await (await request(TRADES)).json());
		expect(board?.offers.map(({ id, incoming }) => [id, incoming])).toEqual([
			[offer.id, true],
		]);
		const path = `${TRADES}/offers/${offer.id}/accept`;
		expect((await post(path, { hash: "not-this" })).response.status).toBe(409);
		expect(both()).toEqual(BEFORE);
		const answers = await Promise.all([
			post(path, { hash: offer.hash }),
			post(path, { hash: offer.hash }),
		]);
		expect(answers.map(({ response }) => response.status)).toContain(200);
		expect(both()).toEqual(AFTER);
		await expectTidy(offer.id);

		signIn(ada);
		const lines = async (way: string) => {
			const answer = await request(`/api/renown/account/history?way=${way}`);
			return JSON.stringify(
				(parseAccountHistory(await answer.json())?.lines ?? []).filter(
					({ source }) => source === "Trades"
				)
			);
		};
		expect(await lines("spent")).toContain(HAT.name);
		const gained = await lines("gained");
		expect(gained).toContain(FRAME.name);
		expect(gained).not.toContain(HAT.name);
	});

	test("is nobody else's to answer", async () => {
		const offer = await sent();
		signIn(cal);
		for (const step of ["accept", "cancel", "decline"]) {
			const { response } = await post(`${TRADES}/offers/${offer.id}/${step}`, {
				hash: offer.hash,
			});
			expect(response.status).toBe(404);
		}
		expect(
			parseTradeBoard(await (await request(TRADES)).json())?.offers
		).toEqual([]);
	});

	test("needs a session, the site's own page, and a body that fits", async () => {
		signIn(null);
		expect((await request(TRADES)).status).toBe(401);
		expect((await post(`${TRADES}/offers`, deal)).response.status).toBe(401);
		signIn(ada);
		const other = await send("POST", `${TRADES}/offers`, deal, {
			origin: "https://example.com",
		});
		expect(other.response.status).toBe(403);
		for (const body of [
			{ ...deal, key: "short" },
			{ ...deal, give: [{ count: 0.5, itemId: "bars" }] },
			{ ...deal, give: [{ count: -1, itemId: "bars" }] },
			{ ...deal, give: "everything" },
		]) {
			const { response } = await post(`${TRADES}/offers`, body);
			expect(response.status).toBeGreaterThanOrEqual(400);
			expect(response.status).toBeLessThan(500);
		}
		expect(both()).toEqual(BEFORE);
	});

	test("another merc's backpack never says how many bars they have", async () => {
		signIn(ben);
		const answer = await request(`${TRADES}/inventory/${ada.steamId}`);
		const { items } = (await answer.json()) as { items: TradeStack[] };
		expect(items.find((stack) => stack.itemId === "bars")?.count).toBe(
			DEFAULT_TRADE_RULES.dailyBars
		);
	});

	test("what lies in an offer shows only to the merc who may counter it", async () => {
		const offer = await sent();
		const seen = async (merc: typeof ada, query: string) => {
			signIn(merc);
			const answer = await request(
				`${TRADES}/inventory/${ada.steamId}${query}`
			);
			const { items } = (await answer.json()) as { items: TradeStack[] };
			return items.some(({ itemId }) => itemId === `item:${HAT.id}`);
		};
		expect(await seen(ben, "")).toBe(false);
		expect(await seen(ben, `?counter=${offer.id}`)).toBe(true);
		expect(await seen(cal, `?counter=${offer.id}`)).toBe(false);
	});
});

test("a live trade over the API, start to end", async () => {
	signIn(ben);
	await request(TRADES);
	signIn(ada);
	const started = await post(`${TRADES}/live`, { with: ben.steamId });
	expect(started.response.status).toBe(200);
	const { id } = started.data.trade as { id: string };
	const step = async (
		merc: typeof ada,
		action: string,
		body: Record<string, unknown> = {}
	) => {
		signIn(merc);
		const now = await request(`${TRADES}/live/${id}?rev=0`);
		const { trade } = (await now.json()) as { trade?: { rev: number } };
		return await post(`${TRADES}/live/${id}/${action}`, {
			rev: trade?.rev ?? 0,
			...body,
		});
	};
	await step(ben, "join");
	expect((await step(ada, "items", { items: ADA_GIVES })).response.status).toBe(
		200
	);
	// The counter counts what lies on it off the shelf, so the board does not.
	signIn(ada);
	const board = parseTradeBoard(await (await request(TRADES)).json());
	expect(board?.inventory.map(({ itemId }) => itemId)).toEqual(
		expect.arrayContaining(ADA_GIVES.map(({ itemId }) => itemId))
	);
	const early = await step(ada, "confirm");
	expect(early.response.status).toBe(409);
	expect(early.data.trade).toBeDefined();
	signIn(cal);
	expect((await request(`${TRADES}/live/${id}?rev=0`)).status).toBe(404);
	expect((await post(`${TRADES}/live/${id}/join`)).response.status).toBe(404);
	expect((await step(ben, "leave")).response.status).toBe(200);
	expect(both()).toEqual(BEFORE);
});

describe("staff", () => {
	test("a mod reads the trades; only an admin changes anything", async () => {
		const offer = await traded();
		signIn(ada);
		expect((await request(STAFF)).status).toBe(403);
		signIn(mod, "mod");
		const seen = parseAdminTrades(await (await request(STAFF)).json());
		expect(seen?.trades.map(({ id }) => id)).toEqual([offer.id]);
		const none = await request(`${STAFF}?merc=${cal.steamId}`);
		expect(parseAdminTrades(await none.json())?.trades).toEqual([]);
		for (const [path, body] of [
			[`${STAFF}/rules`, DEFAULT_TRADE_RULES],
			[`${STAFF}/${offer.id}/reverse`, { reason: "Example reason" }],
		] as const) {
			expect((await post(path, body)).response.status).toBe(403);
		}
		expect(both()).toEqual(AFTER);
	});

	test("an admin sets the rules and takes a trade back", async () => {
		const offer = await traded();
		signIn(admin, "admin");
		const rules = { ...DEFAULT_TRADE_RULES, dailyTrades: 3 };
		const saved = await post(`${STAFF}/rules`, { ...rules, from: KIT_RULES });
		expect(saved.data.rules).toEqual(rules);
		expect(
			(await post(`${STAFF}/rules`, { ...rules, dailyBars: -1 })).response
				.status
		).toBe(400);
		const path = `${STAFF}/${offer.id}/reverse`;
		expect((await post(path, { reason: "" })).response.status).toBe(400);
		expect(both()).toEqual(AFTER);
		expect((await post(path, { reason: "Example" })).response.status).toBe(200);
		await post(path, { reason: "Example" });
		expect(both()).toEqual(BEFORE);
		await expectTidy(offer.id);
	});
});
