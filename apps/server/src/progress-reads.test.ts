import { describe, expect, test } from "bun:test";

import {
	casualXpRequiredForLevel,
	getCasualProgression,
	MAX_PASS_LEVELS,
} from "@renown/game-data";

import type { StoredServerProgress } from "./domain";
import { playerProgressionFromProgress, publicRunSession } from "./domain";
import {
	mergeServerProgress,
	seasonOverXpOf,
	tokenTotal,
	XP_FIELDS,
} from "./progress-reads";

// Example data only: the Steam id, servers and XP below are made up.

const row = (
	serverId: string,
	seasonNumber: number | undefined,
	xp: Record<string, unknown>
): StoredServerProgress => ({
	serverId,
	steamId: "76561190000000001",
	...(seasonNumber === undefined ? {} : { seasonNumber }),
	xp,
});

describe("one level across a merc's game servers (#58, #133)", () => {
	test("no rows is no progress", () => {
		expect(mergeServerProgress([])).toBeUndefined();
	});

	test("every server's XP adds up to one level", () => {
		const merged = mergeServerProgress([
			row("quiet", 3, { career: 200, season: 0, spellShards: 4 }),
			row("busy", 3, { career: 3000, season: 3000, seasonPassLevel: 5 }),
		]);
		expect(merged?.serverId).toBe("quiet");
		expect(merged?.seasonNumber).toBe(3);
		expect(merged?.xp).toEqual({
			career: 3200,
			season: 3000,
			seasonPassLevel: getCasualProgression(3000).level,
			spellShards: 4,
		});
	});

	test("the XP fields of the rows give the same XP as whole rows", () => {
		const whole = [
			{
				...row("quiet", 3, { career: 200, season: 40 }),
				contracts: [{ completed: true, id: "example" }],
				receivedAt: new Date("2026-11-20T12:00:00.000Z"),
				stats: { robotsKilled: 40 },
				syncedAt: new Date("2026-11-20T12:00:00.000Z"),
			},
			{
				...row("busy", 4, { career: 3000, season: 900 }),
				receivedAt: new Date("2026-11-20T12:05:00.000Z"),
				stats: { robotsKilled: 500 },
				syncedAt: new Date("2026-11-20T11:00:00.000Z"),
			},
		];
		// As the database answers a read that asks for XP_FIELDS only.
		const narrow = whole.map(
			(held) =>
				Object.fromEntries(
					Object.entries(held).filter(([key]) => Object.hasOwn(XP_FIELDS, key))
				) as unknown as StoredServerProgress
		);
		expect(narrow[0]).not.toHaveProperty("stats");
		for (const seasonNumber of [undefined, null, 3, 4]) {
			const count = { seasonNumber, siteSeasonXp: 5, siteXp: 70 };
			const wide = mergeServerProgress(whole, count);
			const slim = mergeServerProgress(narrow, count);
			expect(slim?.xp).toEqual(wide?.xp);
			expect(slim?.seasonNumber).toBe(wide?.seasonNumber);
		}
	});

	test("a season rollover keeps career XP and starts the season at 0", () => {
		const merged = mergeServerProgress([
			row("new", 4, { career: 3100, season: 100 }),
			row("old", 3, { career: 3000, season: 3000, seasonPassLevel: 5 }),
		]) as StoredServerProgress;
		expect(merged.xp).toMatchObject({
			career: 6100,
			season: 100,
			seasonPassLevel: 1,
		});
		const now = playerProgressionFromProgress(merged, 50, 4);
		expect(now.careerXp).toBe(6100);
		expect(now.seasonXp).toBe(100);
		const before = playerProgressionFromProgress(
			mergeServerProgress([
				row("old", 3, { career: 3000, season: 3000 }),
			]) as StoredServerProgress,
			50,
			3
		);
		expect(now.careerLevel).toBeGreaterThanOrEqual(before.careerLevel);
	});

	test("rows with no season count as Season 0, odd XP as 0", () => {
		const merged = mergeServerProgress([
			row("a", undefined, { career: "lots", season: -5 }),
			row("b", undefined, { career: 12.7, season: 9 }),
		]);
		expect(merged?.seasonNumber).toBe(0);
		expect(merged?.xp).toMatchObject({ career: 12, season: 9 });
	});

	test("XP from the site counts on top, in the season in force", () => {
		const rows = [row("a", 3, { career: 1000, season: 400 })];
		expect(
			mergeServerProgress(rows, { seasonNumber: 3, siteXp: 250 })?.xp
		).toMatchObject({ career: 1250, season: 650 });
		// The season started over, and the merc only used the site since.
		const next = mergeServerProgress(rows, { seasonNumber: 4, siteXp: 250 });
		expect(next?.seasonNumber).toBe(4);
		expect(next?.xp).toMatchObject({ career: 1250, season: 250 });
	});

	test("site XP from an old season is in the career only (#136)", () => {
		const rows = [row("a", 4, { career: 1000, season: 400 })];
		const merged = mergeServerProgress(rows, {
			seasonNumber: 4,
			siteSeasonXp: 100,
			siteXp: 600,
		});
		expect(merged?.xp).toMatchObject({ career: 1600, season: 500 });
		const alone = mergeServerProgress(
			[],
			{ seasonNumber: 4, siteSeasonXp: 0, siteXp: 600 },
			"76561190000000001"
		);
		expect(alone?.seasonNumber).toBe(4);
		expect(alone?.xp).toMatchObject({
			career: 600,
			season: 0,
			seasonPassLevel: 1,
		});
	});

	test("a merc who never played has a level from the site's XP alone", () => {
		const merged = mergeServerProgress(
			[],
			{ seasonNumber: 3, siteXp: 2000 },
			"76561190000000001"
		) as StoredServerProgress;
		expect(merged.serverId).toBeUndefined();
		expect(merged.syncedAt).toBeUndefined();
		expect(playerProgressionFromProgress(merged, 50, 3)).toMatchObject({
			careerXp: 2000,
			seasonXp: 2000,
		});
	});

	test("seasons that keep their XP add every season up, to level 100", () => {
		const rows = [
			row("new", 4, { career: 100, season: 100 }),
			row("old", 3, { career: 3000, season: 3000 }),
		];
		const kept = mergeServerProgress(rows, { seasonNumber: null });
		expect(kept?.xp).toMatchObject({ career: 3100, season: 3100 });
		const huge = rows.map((one) => ({
			...one,
			xp: { career: 170_000, season: 170_000 },
		}));
		const capped = mergeServerProgress(huge, { seasonNumber: null });
		expect(capped?.xp).toMatchObject({
			career: 340_000,
			season: casualXpRequiredForLevel(MAX_PASS_LEVELS),
			seasonPassLevel: 100,
		});
	});
});

describe("season XP past level 100 over all servers (#1154)", () => {
	const cap = casualXpRequiredForLevel(MAX_PASS_LEVELS);
	const overOf = (
		rows: StoredServerProgress[],
		siteXp = 0,
		seasonNumber = 3
	): number =>
		seasonOverXpOf(mergeServerProgress(rows, { seasonNumber, siteXp }), 3);

	test("is what the servers and the site together have over it", () => {
		const rows = [
			row("a", 3, { season: cap - 1000 }),
			row("b", 3, { season: 6000 }),
		];
		expect(overOf(rows)).toBe(5000);
		expect(overOf(rows, 250)).toBe(5250);
	});

	test("is nothing for one server, which reports its own overtime", () => {
		expect(overOf([row("a", 3, { season: cap })])).toBe(0);
		// Also when a row holds more than a server reports.
		expect(overOf([row("a", 3, { season: cap + 9000 })])).toBe(0);
		expect(overOf([row("a", 3, { season: 900 })])).toBe(0);
	});

	test("counts one season only", () => {
		const rows = [row("a", 3, { season: cap }), row("b", 2, { season: 9000 })];
		expect(overOf(rows)).toBe(0);
		const next = [row("a", 4, { season: cap }), row("b", 4, { season: 9000 })];
		expect(overOf(next, 0, 4)).toBe(0);
	});
});

describe("tokens across a merc's game servers (#273)", () => {
	const held = (
		serverId: string,
		receivedAt: string,
		inventory: StoredServerProgress["inventory"]
	): StoredServerProgress => ({
		...row(serverId, 3, { career: 10, season: 10 }),
		inventory,
		receivedAt: new Date(receivedAt),
	});

	test("the backpack holds every server's tokens, added up", () => {
		const merged = mergeServerProgress([
			held("missions", "2026-12-18T04:00:00Z", {
				equippedSpell: "fireball",
				spellTokens: { fireball: 1 },
				tokens: { "scout:elite": 2, "soldier:freelance": 1 },
			}),
			held("expeditions", "2026-12-15T08:00:00Z", {
				spellTokens: { bats: 1, fireball: 2 },
				tokens: { "heavy:freelance": 4, "scout:elite": 3 },
			}),
		]);
		expect(merged?.inventory).toEqual({
			equippedSpell: "fireball",
			spellTokens: { bats: 1, fireball: 3 },
			tokens: {
				"heavy:freelance": 4,
				"scout:elite": 5,
				"soldier:freelance": 1,
			},
		});
	});

	test("the newest report is the one the API took last, not the server clock's", () => {
		const late = {
			...held("fast-clock", "2026-12-17T00:00:00Z", { tokens: {} }),
			syncedAt: new Date("2027-06-01T00:00:00Z"),
		};
		const merged = mergeServerProgress([
			late,
			held("missions", "2026-12-18T00:00:00Z", { tokens: { "spy:elite": 1 } }),
		]);
		expect(merged?.serverId).toBe("missions");
		expect(merged?.inventory?.tokens).toEqual({ "spy:elite": 1 });
	});

	test("odd counts hold nothing, and no report keeps no inventory", () => {
		const merged = mergeServerProgress([
			held("a", "2026-12-18T00:00:00Z", {
				tokens: { "medic:elite": 2.8, "pyro:elite": -2, "sniper:elite": "9" },
			}),
		]);
		expect(merged?.inventory?.tokens).toEqual({ "medic:elite": 2 });
		expect(
			mergeServerProgress([row("b", 3, { career: 5 })])?.inventory
		).toBeUndefined();
	});

	test("a token total counts whole, positive tokens only", () => {
		expect(tokenTotal({ tokens: { a: 2, b: 0, c: -1, d: 1.5 } })).toBe(3);
		expect(tokenTotal(undefined)).toBe(0);
		expect(tokenTotal({ tokens: "x" })).toBe(0);
	});
});

describe("stats across a merc's game servers", () => {
	const played = (
		serverId: string,
		stats: Record<string, unknown>
	): StoredServerProgress => ({ ...row(serverId, 3, { career: 10 }), stats });

	test("counters add up, a best keeps the highest", () => {
		const merged = mergeServerProgress([
			played("quiet", { bestWave: 3, missionsCompleted: 1, robotsKilled: 40 }),
			played("busy", {
				bestWave: 7,
				damageAssist: 90,
				missionsCompleted: 4,
				robotsKilled: 500,
			}),
		]);
		expect(merged?.stats).toEqual({
			bestWave: 7,
			damageAssist: 90,
			missionsCompleted: 5,
			robotsKilled: 540,
		});
	});

	test("odd counts add nothing, and rows with no stats keep none", () => {
		expect(
			mergeServerProgress([
				played("a", { kills: -4, robotsKilled: "9", unknownStat: 5 }),
				played("b", { kills: 2 }),
			])?.stats
		).toEqual({ kills: 2 });
		expect(
			mergeServerProgress([row("c", 3, { career: 5 })])?.stats
		).toBeUndefined();
	});
});

describe("a run in the latest runs (#948)", () => {
	test("a won Raid is a win, a lost one is not", () => {
		const raid = {
			completed: false,
			map: "mvm_mannworks",
			missionId: "example",
			mode: "expedition",
			runId: "mvm_mannworks-s1764500001",
			steamId: "76561190000000001",
			wave: 1,
		};
		const objectiveWin = { runId: "mvm_mannworks-1764500001", seconds: 420 };
		expect(publicRunSession({ ...raid, objectiveWin }).completed).toBe(true);
		expect(publicRunSession(raid).completed).toBe(false);
		expect(publicRunSession({ ...raid, completed: true }).completed).toBe(true);
	});
});
