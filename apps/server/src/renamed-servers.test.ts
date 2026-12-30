import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import { readServerRows } from "./contract-share";
import { XP_GRANTS } from "./birthday-records";
import type { StoredServerProgress } from "./domain";
import { levelFiguresOf } from "./levels-store";
import { noPayouts, openPayouts } from "./payout-delivery";
import { PAYOUT_DELIVERIES } from "./payout-delivery-model";
import { mergeServerProgress } from "./progress-reads";
import {
	foldRenamedStats,
	formerStats,
	withoutRenamed,
} from "./renamed-servers";
import { readSiteXp } from "./site-xp";
import {
	recordStatTotals,
	STAT_COMMUNITY,
	STAT_MARKS,
	STAT_TOTALS,
} from "./stat-totals-store";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { readServerShare } from "./xp-share";

// A renamed game server (#222) counts once. Example data only: the mercs and
// the numbers below are made up.

const OLD = "missions-chicago";
const NEW = "missions-sg";
const ada = "76561198000006001";
const ben = "76561198000006002";
const cat = "76561198000006003";

const database = createFakeMongoClient();
const db = database as unknown as Db;

const row = (
	serverId: string,
	career: number,
	robotsKilled: number
): StoredServerProgress => ({
	inventory: { spellTokens: {}, tokens: { bonk: robotsKilled } },
	seasonNumber: 1,
	serverId,
	stats: { robotsKilled },
	steamId: ada,
	xp: { career, season: career },
});

beforeEach(() => database.clear());

describe("what a renamed server left under its old id", () => {
	const ids = (held: string[]) => withoutRenamed(held, (id) => id);

	test("goes once the new id has reported, and stays until then", () => {
		expect(ids([OLD, NEW, "expeditions-chicago"])).toEqual([
			NEW,
			"expeditions-chicago",
		]);
		expect(ids([OLD, "renown-cluster"])).toEqual([OLD, "renown-cluster"]);
	});

	test("adds no XP, stats or tokens a second time", () => {
		const merged = mergeServerProgress([
			row(NEW, 900, 90),
			row(OLD, 500, 50),
			row("expeditions-sg", 100, 10),
		]);
		expect(merged?.xp?.career).toBe(1000);
		expect(merged?.xp?.season).toBe(1000);
		expect(merged?.stats).toEqual({ robotsKilled: 100 });
		expect(merged?.inventory?.tokens).toEqual({ bonk: 100 });
	});

	test("adds no class XP or seconds a second time", () => {
		const held = (scout: number) => ({
			careerXp: scout,
			classSeconds: { scout },
			classXp: { scout },
			seasonNumber: 1,
			seasonOvertimeXp: scout,
		});
		expect(
			levelFiguresOf({ servers: { [NEW]: held(70), [OLD]: held(40) } }, 1)
		).toEqual({
			careerXp: 70,
			classSeconds: { scout: 70 },
			classXp: { scout: 70 },
			seasonOvertimeXp: 70,
		});
	});

	test("is not another server to the renamed one", async () => {
		database.seed("renown_server_progress", [
			{ ...row(OLD, 500, 50) },
			{ ...row("expeditions-sg", 100, 10) },
		]);
		database.seed("renown_levels", [
			{
				_id: ada,
				servers: {
					"expeditions-sg": { classXp: { scout: 3 } },
					[OLD]: { classXp: { scout: 40 } },
				},
			},
		]);
		expect(
			(await readServerRows(db, ada, NEW)).map(({ serverId }) => serverId)
		).toEqual(["expeditions-sg"]);
		const share = await readServerShare(
			db,
			{ contracts: [], serverId: NEW, steamId: ada },
			1
		);
		expect(share.xp).toMatchObject({
			careerXp: 100,
			classXp: { scout: 3 },
		});
	});
});

describe("the first report under the new id", () => {
	test("grows from what the server last reported under the old one", async () => {
		database.seed("renown_server_progress", [
			{ ...row(OLD, 500, 50) },
			{ ...row("expeditions-sg", 100, 10) },
		]);
		const merc = (serverId: string) => ({ serverId, steamId: ada });
		expect(await formerStats(db, merc(NEW))).toEqual({ robotsKilled: 50 });
		// Never renamed, or never reported under an old id: nothing to go on.
		expect(await formerStats(db, merc("renown-cluster"))).toBeNull();
		expect(await formerStats(db, merc("expeditions-sg"))).toBeNull();
	});

	test("holds the site XP the server took under the old one", async () => {
		const at = (minute: number) => new Date(Date.UTC(2026, 11, 18, 16, minute));
		database.seed(XP_GRANTS, [
			{
				_id: "duty",
				createdAt: at(0),
				paidAt: at(10),
				paidBy: OLD,
				steamId: ada,
				xp: 250,
			},
		]);
		const old = { ...row(OLD, 500, 50), receivedAt: at(10) };
		const now = { ...row(NEW, 900, 90), receivedAt: at(30) };
		expect((await readSiteXp(db, [ada], [old])).get(ada)?.career).toBe(250);
		expect((await readSiteXp(db, [ada], [now, old])).size).toBe(0);
	});

	test("gets the payouts the old id was given and never paid", async () => {
		const delivery = { answer: noPayouts(), failed: [], startedAt: new Date() };
		database.seed(PAYOUT_DELIVERIES, [
			{ ...delivery, _id: "0123456789ab", serverId: OLD, steamId: ada },
		]);
		const report = { hold: false, paid: [], tokens: true };
		const open = (serverId: string) =>
			openPayouts(db, { serverId, steamId: ada }, report, new Date());
		expect((await open("expeditions-sg")).resend).toBeNull();
		expect((await open(NEW)).resend?.payoutId).toBe("0123456789ab");
	});
});

describe("stat totals over a rename", () => {
	const report = (
		serverId: string,
		sequence: number,
		robotsKilled: number,
		steamId = ada
	) =>
		recordStatTotals(db, {
			now: new Date(sequence),
			previousStats: null,
			seasonNumber: 1,
			sequence,
			serverId,
			stats: { bestWave: 5, robotsKilled },
			steamId,
		});
	const totalsOf = (steamId: string) =>
		database.documents(STAT_TOTALS).find(({ _id }) => _id === steamId);
	const both = (robotsKilled: number) => ({
		career: { bestWave: 5, robotsKilled },
		seasons: { 1: { bestWave: 5, robotsKilled } },
	});

	test("the first report under the new id adds only what is new", async () => {
		await report(OLD, 1, 50);
		await report(NEW, 2, 58);
		await report(NEW, 3, 60);
		expect(totalsOf(ada)).toMatchObject(both(60));
		expect(database.documents(STAT_COMMUNITY)).toMatchObject([
			{ career: { robotsKilled: 60 }, mercs: 1 },
		]);
		// Counted right already: nothing to take off.
		expect(await foldRenamedStats(db)).toBe(0);
		expect(totalsOf(ada)).toMatchObject(both(60));
	});

	test("counts added twice before come off once", async () => {
		const mark = (serverId: string, steamId: string, robotsKilled: number) => ({
			_id: `${serverId}:${steamId}`,
			sequence: 1,
			stats: { bestWave: 5, robotsKilled },
		});
		database.seed(STAT_MARKS, [
			mark(OLD, ada, 50),
			mark(NEW, ada, 60),
			// Not back since the rename.
			mark(OLD, ben, 7),
			// Started again from nothing under the new id: both counts are real.
			mark(OLD, cat, 30),
			mark(NEW, cat, 4),
		]);
		database.seed(STAT_TOTALS, [
			{ _id: ada, steamId: ada, ...both(110) },
			{ _id: ben, steamId: ben, ...both(7) },
			{ _id: cat, steamId: cat, ...both(34) },
		]);
		database.seed(STAT_COMMUNITY, [{ _id: "all", mercs: 3, ...both(151) }]);

		expect(await foldRenamedStats(db)).toBe(1);
		expect(await foldRenamedStats(db)).toBe(0);
		expect(totalsOf(ada)).toMatchObject(both(60));
		expect(totalsOf(ben)).toMatchObject(both(7));
		expect(totalsOf(cat)).toMatchObject(both(34));
		expect(database.documents(STAT_COMMUNITY)).toMatchObject([
			{ mercs: 3, ...both(101) },
		]);
		// The next report goes on from the new mark.
		await report(NEW, 2, 65);
		expect(totalsOf(ada)).toMatchObject(both(65));
	});
});
