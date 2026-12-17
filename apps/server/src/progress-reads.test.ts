import { describe, expect, test } from "bun:test";

import {
	casualXpRequiredForLevel,
	getCasualProgression,
	MAX_PASS_LEVELS,
} from "@renown/game-data";

import type { StoredServerProgress } from "./domain";
import { playerProgressionFromProgress } from "./domain";
import { mergeServerProgress } from "./progress-reads";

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
