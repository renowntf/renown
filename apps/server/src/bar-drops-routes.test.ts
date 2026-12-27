import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { BAR_DROP_CAPS } from "@renown/game-data";
import type { Db } from "mongodb";

import { holdBars, releaseBars } from "./bars-ready";
import {
	database,
	defaultPayload,
	postJson,
	request,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

// Gold bars and bundles picked up in a match (#270): each pickup pays once,
// and never past the caps of a pickup, a match and a day, whatever the game
// server says. Example data only.

useRenownRoutes();

// After the harness: these load the database module, which reads the env
// the harness mocks.
const { barDropCredits } = await import("./bar-drops");
const { creditBarEntries, payDeferredBarCredits } = await import("./bar-store");

const SERVER = "teufort-01";
const COUNTS = "renown_bar_drops";
const LEDGER = "renown_bar_ledger";
const WALLETS = "renown_cosmetics";
const DAY = Date.UTC(2026, 0, 5, 12);
const db = database as unknown as Db;
const { steamId } = defaultPayload;
const auth = { authorization: `Bearer ${syncToken}` };

function bar(id: string, match = "1767600000", bars = 1) {
	return { bars, id, kind: "gold-bar" as const, match };
}

function bundle(id: string, match = "1767600000", bars = 3) {
	return { bars, id, kind: "bar-bundle" as const, match };
}

type Drop = ReturnType<typeof bar> | ReturnType<typeof bundle>;

function grant(grants: unknown[], headers: Record<string, string> = auth) {
	return postJson(
		"/api/renown/bars/server-grant",
		{ grants, serverId: SERVER, steamId },
		headers
	);
}

/** What the route does with a report, at a time and on a database of choice. */
async function pay(drops: Drop[], at = DAY, on = db) {
	const now = new Date(at);
	const { capped, credits } = await barDropCredits(
		on,
		steamId,
		SERVER,
		drops,
		now
	);
	return { capped, paid: await creditBarEntries(on, steamId, credits, now) };
}

const balance = () =>
	database.documents(WALLETS).find((doc) => doc._id === steamId)?.bars ?? 0;
const ledger = () => database.documents(LEDGER);
const counts = () => database.documents(COUNTS)[0];

beforeEach(resetRouteInvariants);
afterEach(releaseBars);

describe("Bars found in a match: the route", () => {
	test("a pickup pays once and leaves a line in the ledger", async () => {
		const first = await grant([bar("1-2-3")]);
		expect(first.status).toBe(200);
		expect(await first.json()).toEqual({ bars: 1, paid: 1 });
		// The answer was lost, so the plugin sends it again.
		expect(await (await grant([bar("1-2-3")])).json()).toEqual({
			bars: 1,
			paid: 0,
		});
		expect(ledger()).toEqual([
			expect.objectContaining({
				amount: 1,
				applied: true,
				key: `gold-bar:${SERVER}:1-2-3`,
				reason: "Gold bar found in a match",
			}),
		]);
	});

	test("goes along with a level and a crystal", async () => {
		const response = await grant([
			{ kind: "career-level", level: 12 },
			{ id: "1-2-3", kind: "chaos-crystal" },
			bundle("1-2-3"),
		]);
		expect(await response.json()).toEqual({ bars: 6, paid: 6 });
	});

	test("cuts a match at its cap and says so", async () => {
		const response = await grant([bundle("1"), bundle("2"), bar("3")]);
		expect(await response.json()).toEqual({
			bars: BAR_DROP_CAPS.match,
			dropCap: "match",
			paid: BAR_DROP_CAPS.match,
		});
		// Nothing left in this match; 200, so the plugin is done with it.
		const more = await grant([bar("4")]);
		expect(more.status).toBe(200);
		expect(await more.json()).toMatchObject({ dropCap: "match", paid: 0 });
	});

	test("refuses a malformed pickup and a caller without the token", async () => {
		const { match, ...noMatch } = bar("1");
		for (const drop of [
			noMatch,
			{ ...bar("1"), bars: 0 },
			{ ...bar("1"), bars: 1.5 },
			{ ...bar("1"), id: "Not An Id" },
			{ ...bar("1"), note: match },
		]) {
			expect((await grant([drop])).status).toBe(400);
		}
		expect((await grant([bar("1")], {})).status).toBe(503);
		expect(ledger()).toHaveLength(0);
		expect(database.documents(COUNTS)).toHaveLength(0);
	});

	test("the plugin hears that this API pays drops", async () => {
		const response = await request(
			`/api/renown/player-config?serverId=${SERVER}&steamId=${steamId}&currency=bars&shards=0`,
			{ headers: auth }
		);
		expect(await response.json()).toMatchObject({ barDrops: true });
	});

	test("waits while the wallets are held and is paid after", async () => {
		holdBars();
		const drops = [bundle("1"), bundle("2")];
		const held = await grant(drops);
		expect(await held.json()).toMatchObject({ bars: null, paid: 0 });
		await grant(drops);
		expect(ledger()).toHaveLength(0);
		releaseBars();
		await payDeferredBarCredits(db, new Date());
		expect(balance()).toBe(BAR_DROP_CAPS.match);
		await grant(drops);
		expect(balance()).toBe(BAR_DROP_CAPS.match);
	});
});

describe("Bars found in a match: the caps", () => {
	test("one pickup never pays more than its cap", async () => {
		expect(await pay([bundle("1", "1", 100)])).toEqual({
			capped: null,
			paid: BAR_DROP_CAPS.pickup,
		});
	});

	test("a day has its own cap over every match, and the next one is new", async () => {
		let paid = 0;
		for (let match = 1; match <= 5; match++) {
			const drops = [
				bundle(`${match}-1`, `${match}`),
				bar(`${match}-2`, `${match}`),
			];
			paid += (await pay(drops)).paid;
		}
		expect(paid).toBe(BAR_DROP_CAPS.day);
		expect(await pay([bar("6-1", "6")])).toEqual({ capped: "day", paid: 0 });
		const tomorrow = DAY + 24 * 60 * 60 * 1000;
		expect(await pay([bar("6-2", "6")], tomorrow)).toEqual({
			capped: null,
			paid: 1,
		});
		// A match that runs over midnight keeps its count.
		expect(await pay([bundle("1-3", "1")], tomorrow)).toEqual({
			capped: "match",
			paid: 0,
		});
	});

	test("the same match name on another server is another match", async () => {
		await pay([bundle("1"), bar("2")]);
		const other = await barDropCredits(
			db,
			steamId,
			"expeditions-01",
			[bar("1")],
			new Date(DAY)
		);
		expect(other.credits).toHaveLength(1);
	});

	test("hold for pickups sent at the same time", async () => {
		const sent = await Promise.all(
			["1", "2", "3", "4", "5", "6"].map((id) => pay([bar(id)]))
		);
		const paid = sent.reduce((sum, answer) => sum + answer.paid, 0);
		expect(paid).toBe(BAR_DROP_CAPS.match);
		expect(balance()).toBe(BAR_DROP_CAPS.match);
		expect(counts()).toMatchObject({ dayBars: BAR_DROP_CAPS.match });
	});

	test("hold when another pickup gets in before the write", async () => {
		await pay([bar("1")]);
		const between = interruptedDb(database, COUNTS, 1, () =>
			pay([bundle("2")])
		);
		expect(await pay([bar("3")], DAY, between)).toEqual({
			capped: "match",
			paid: 0,
		});
		expect(balance()).toBe(BAR_DROP_CAPS.match);
	});

	test("a crash at any write neither pays nor counts twice", async () => {
		const crashes: [string, number][] = [
			[COUNTS, 1],
			[LEDGER, 1],
			[WALLETS, 1],
			[WALLETS, 2],
			[LEDGER, 2],
		];
		for (const [index, [name, nth]] of crashes.entries()) {
			resetRouteInvariants();
			const drops = [bar(`${index}`)];
			const cut = interruptedDb(database, name, nth, crash);
			await expect(pay(drops, DAY, cut)).rejects.toThrow("Example crash");
			await Promise.all([pay(drops), pay(drops)]);
			expect(balance()).toBe(1);
			expect(counts()).toMatchObject({ dayBars: 1 });
			expect(ledger()).toEqual([expect.objectContaining({ applied: true })]);
		}
	});

	test("a pickup its document forgot is still paid once", async () => {
		await pay([bar("1")]);
		database.clear(COUNTS);
		expect(await pay([bar("1")])).toEqual({ capped: null, paid: 0 });
		expect(balance()).toBe(1);
	});
});
