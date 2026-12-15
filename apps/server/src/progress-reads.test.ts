import { describe, expect, test } from "bun:test";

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

describe("one level across a merc's game servers (#58)", () => {
	test("no rows is no progress", () => {
		expect(mergeServerProgress([])).toBeUndefined();
	});

	test("the newest row on a quiet server does not drop the level", () => {
		const merged = mergeServerProgress([
			row("quiet", 3, { career: 200, season: 0, spellShards: 4 }),
			row("busy", 3, { career: 3000, season: 3000, seasonPassLevel: 5 }),
		]);
		expect(merged?.serverId).toBe("quiet");
		expect(merged?.seasonNumber).toBe(3);
		expect(merged?.xp).toEqual({
			career: 3000,
			season: 3000,
			seasonPassLevel: 5,
			spellShards: 4,
		});
	});

	test("a season rollover keeps career XP and starts the season at 0", () => {
		const merged = mergeServerProgress([
			row("new", 4, { career: 3100, season: 100 }),
			row("old", 3, { career: 3000, season: 3000, seasonPassLevel: 5 }),
		]) as StoredServerProgress;
		expect(merged.xp).toMatchObject({
			career: 3100,
			season: 100,
			seasonPassLevel: 0,
		});
		const now = playerProgressionFromProgress(merged, 50, 4);
		expect(now.careerXp).toBe(3100);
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
});
