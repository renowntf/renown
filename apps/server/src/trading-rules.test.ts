import { describe, expect, test } from "bun:test";
import {
	CONFIRM_QUIET_MS,
	parseAdminTrades,
	type TradeRules,
} from "@renown/game-data";

import { admin, database, request, send, START } from "./chat-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";
import { seedApp, signInStaff, stepLog } from "./test-helpers/staff-session";
import {
	atEveryWrite,
	db,
	dies,
	KIT_RULES,
	later,
	now,
	saveTradeRules,
	seedDeal,
	useTrades,
} from "./test-helpers/trade-kit";

const { rulesChanges } = await import("./trading/rules-log");
const { readTradeRules } = await import("./trading/rules-store");

// The rules of trading: who may change them, and the log of every change.
// Example data only.

useTrades();

const RULES = "/api/renown/admin/trades/rules";
const LOG = "renown_trade_rules_log";
const STAFF = { id: "example-admin", name: "Example Admin" };
const OTHER = { id: "example-owner", name: "Example Owner" };

/** `from` are the rules the page showed. */
const post = (rules: TradeRules, from: TradeRules | undefined = KIT_RULES) =>
	send("POST", RULES, { ...rules, from }, { origin: TEST_ORIGIN });
const save = (change: Partial<TradeRules>, by = STAFF, at = now) =>
	saveTradeRules(db, { ...KIT_RULES, ...change }, by, at);

/** Every change starts from what the one before it left. */
async function expectWhole(): Promise<void> {
	const changes = (await rulesChanges(db)).reverse();
	let before: TradeRules = KIT_RULES;
	for (const [index, change] of changes.entries()) {
		expect(change.rev).toBe(index + 1);
		expect(change.from).toEqual(before);
		before = change.to;
	}
	expect(await readTradeRules(db)).toEqual(before);
}

describe("saving the rules", () => {
	test("asks an admin to confirm it is them", async () => {
		seedApp(admin.id);
		const rules = { ...KIT_RULES, dailyTrades: 4 };
		signInStaff("admin", new Date(START - CONFIRM_QUIET_MS - 1));
		const asked = await post(rules);
		expect(asked.response.status).toBe(403);
		expect(asked.data.code).toBe("confirm_it_is_you");
		signInStaff("mod", new Date(START));
		expect((await post(rules)).response.status).toBe(403);
		expect(await readTradeRules(db)).toEqual(KIT_RULES);
		expect(database.documents(LOG)).toEqual([]);

		signInStaff("admin", new Date(START));
		expect((await post(rules)).response.status).toBe(200);
		expect(await readTradeRules(db)).toEqual(rules);
		expect(stepLog()).toContain(`critical POST ${RULES}`);
		const page = parseAdminTrades(
			await (await request("/api/renown/admin/trades")).json()
		);
		expect(page?.changes).toMatchObject([
			{ by: admin.name, from: KIT_RULES, rev: 1, to: rules },
		]);
	});

	test("from an old copy of the page is refused", async () => {
		signInStaff("admin", new Date(START));
		const theirs = { ...KIT_RULES, items: false };
		expect((await post(theirs)).response.status).toBe(200);
		const mine = { ...KIT_RULES, dailyTrades: 4 };
		const stale = await post(mine);
		expect(stale.response.status).toBe(409);
		expect(stale.data.error).toBe(
			"Somebody changed the rules after you opened this page. Nothing was saved. Look at what is set now, then make your change."
		);
		const old = await send("POST", RULES, mine, { origin: TEST_ORIGIN });
		expect(old.response.status).toBe(409);
		expect(await readTradeRules(db)).toEqual(theirs);
		expect(database.documents(LOG)).toHaveLength(1);
		const both = { ...theirs, dailyTrades: 4 };
		expect((await post(both, theirs)).response.status).toBe(200);
		expect(await readTradeRules(db)).toEqual(both);
	});

	test("two at the same moment: one is saved, one is refused", async () => {
		signInStaff("admin", new Date(START));
		const both = await Promise.all([
			post({ ...KIT_RULES, missions: 7 }),
			post({ ...KIT_RULES, missions: 8 }),
		]);
		expect(both.map(({ response }) => response.status).sort()).toEqual([
			200, 409,
		]);
		expect(database.documents(LOG)).toHaveLength(1);
	});
});

describe("the log of the rules", () => {
	test("keeps every change, with who, when, from and to", async () => {
		await save({ dailyTrades: 5 });
		await save({ dailyTrades: 5, items: false }, OTHER, later(1000));
		// The same rules again are no change.
		await save({ dailyTrades: 5, items: false }, STAFF, later(2000));
		const changes = await rulesChanges(db);
		expect(changes.map(({ at, by, rev }) => [rev, by.name, at])).toEqual([
			[2, OTHER.name, later(1000)],
			[1, STAFF.name, now],
		]);
		expect(changes[0]?.from.items).toBe(true);
		expect(changes[0]?.to.items).toBe(false);
		await expectWhole();
	});

	test("misses nothing when saves come at the same moment", async () => {
		await Promise.all(
			[1, 2, 3, 4, 5].map((missions) => save({ missions: missions + 5 }))
		);
		expect(database.documents(LOG)).toHaveLength(5);
		await expectWhole();
	});

	test("misses nothing when a save is cut off at any write", async () => {
		const writes = await atEveryWrite(async (nth) => {
			seedDeal();
			await save({ missions: 7 });
			const died = await dies(nth, (broken) =>
				saveTradeRules(broken, { ...KIT_RULES, missions: 8 }, OTHER, now)
			);
			await save({ missions: 9 });
			await expectWhole();
			expect((await readTradeRules(db)).missions).toBe(9);
			return died;
		});
		expect(writes).toBeGreaterThanOrEqual(2);
	});
});
