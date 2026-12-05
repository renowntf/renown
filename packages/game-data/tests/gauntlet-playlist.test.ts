import { describe, expect, test } from "bun:test";

import {
	ALWAYS_TRACKED_CONTRACTS,
	COMPETITIVE_PLAYLISTS,
	DEFAULT_STATS,
	GAUNTLET_CONTRACTS,
	GAUNTLET_WEEKLY_MAPS,
	GAUNTLET_EVENTS,
	GAUNTLET_PLAYLIST,
	gauntletWeeklyPicks,
	getPlaylistNextMap,
	getPlaylistState,
	isExpeditionAotMap,
	isPlaylistId,
	MVM_MISSIONS,
	playlistById,
	playlistOf,
	statDefinition,
} from "../src/index";

const DAY = new Date(Date.UTC(2026, 11, 2, 12, 0));
const NEXT_DAY = new Date(Date.UTC(2026, 11, 3, 12, 0));
// Tuesday 8 Dec: the next rotation week.
const NEXT_WEEK = new Date(Date.UTC(2026, 11, 8, 12, 0));
const STOCK_MAP_IDS = new Set(MVM_MISSIONS.map((mission) => mission.mapId));

describe("Gauntlet playlist", () => {
	test("is a weekly squad playlist on the Expedition engine", () => {
		expect(isPlaylistId("gauntlet")).toBe(true);
		const playlist = playlistById("gauntlet");
		expect(playlist).toBe(GAUNTLET_PLAYLIST);
		expect(playlist).toMatchObject({
			accent: "haunted",
			cadence: "weekly",
			durationLabel: "Until you fall",
			label: "Gauntlet",
			maxPlayers: 6,
			minPlayers: 1,
			mode: "expedition",
			objective: "gauntlet",
			tagline: "One run. Three spare parts. Pick your perks.",
			xpMultiplier: 1.25,
		});
		expect(playlist.dropIn).toBeUndefined();
		expect(playlist.rules).toEqual([
			"3 random perks after every wave, pick 1",
			"3 Spare Parts for the squad",
			"Every 5th wave a boss",
		]);
	});

	test("runs 3 maps a week from the Expedition pool, no modifiers, no Big Squad", () => {
		const state = getPlaylistState("gauntlet", DAY);
		const entries = state.current.entries;
		expect(entries).toHaveLength(GAUNTLET_WEEKLY_MAPS);
		expect(new Set(entries.map((entry) => entry.mapId)).size).toBe(
			entries.length
		);
		for (const entry of entries) {
			expect(
				STOCK_MAP_IDS.has(entry.mapId) || isExpeditionAotMap(entry.mapId)
			).toBe(true);
			expect(entry).toMatchObject({
				mode: "expedition",
				objective: "gauntlet",
				startWave: 1,
				waves: null,
			});
			expect(entry.subtitle).toBe(`Until you fall · ${entry.mapLabel}`);
		}
		expect(state.current.modifiers).toEqual([]);
		expect(state.current.key).toBe("week-2969");
		expect(state.next.startsAt).toBe(state.current.endsAt);
	});

	test("is the same for everyone all week and new the next week", () => {
		const ids = (date: Date) =>
			getPlaylistState("gauntlet", date)
				.current.entries.map((entry) => entry.id)
				.join(",");
		expect(ids(NEXT_DAY)).toBe(ids(DAY));
		expect(getPlaylistState("gauntlet", NEXT_DAY).current.key).toBe(
			"week-2969"
		);
		const weeks = new Set(
			Array.from({ length: 6 }, (_, week) =>
				ids(new Date(DAY.getTime() + week * 7 * 86_400_000))
			)
		);
		expect(weeks.size).toBeGreaterThan(1);
		expect(getPlaylistState("gauntlet", NEXT_WEEK).current.key).toBe(
			"week-2970"
		);
	});

	test("the weekly draw keeps maps distinct and ignores the pool's order", () => {
		const pool = [
			{ map: "a", n: 1 },
			{ map: "a", n: 2 },
			{ map: "b", n: 3 },
			{ map: "c", n: 4 },
			{ map: "d", n: 5 },
		];
		const picks = gauntletWeeklyPicks(pool, (entry) => entry.map, "week-2969");
		expect(picks).toHaveLength(3);
		expect(new Set(picks.map((entry) => entry.map)).size).toBe(3);
		expect(
			gauntletWeeklyPicks(
				[...pool].reverse(),
				(entry) => entry.map,
				"week-2969"
			).map((e) => e.map)
		).toEqual(picks.map((entry) => entry.map));
		expect(
			gauntletWeeklyPicks(pool.slice(0, 2), (entry) => entry.map, "x")
		).toHaveLength(1);
	});

	test("the next map carries the objective and the multiplier to the game server", () => {
		const next = getPlaylistNextMap("gauntlet", DAY);
		expect(next.objective).toBe("gauntlet");
		expect(next.mode).toBe("expedition");
		expect(next.xpMultiplier).toBe(1.25);
		expect(next.modifiers).toEqual([]);
	});

	test("its runs have their own board", () => {
		expect(COMPETITIVE_PLAYLISTS).toContain("gauntlet");
		expect(playlistOf("gauntlet", "expedition")).toBe("gauntlet");
	});
});

describe("Gauntlet stats and contracts", () => {
	test("adds gauntletRuns, gauntletBestDepth (a best) and perksPicked", () => {
		expect(DEFAULT_STATS).toMatchObject({
			gauntletBestDepth: 0,
			gauntletRuns: 0,
			perksPicked: 0,
		});
		expect(statDefinition("gauntletBestDepth")?.kind).toBe("best");
		expect(statDefinition("gauntletRuns")?.kind).toBe("counter");
		expect(statDefinition("perksPicked")?.kind).toBe("counter");
	});

	test("seeds Into the gauntlet and Deep run on every game server", () => {
		const byId = new Map(GAUNTLET_CONTRACTS.map((row) => [row.id, row]));
		expect(byId.get("gauntlet-into-the-gauntlet")).toMatchObject({
			event: GAUNTLET_EVENTS.waveCleared,
			filters: {},
			goal: 25,
			mode: "expedition",
			title: "Into the gauntlet",
		});
		expect(byId.get("gauntlet-deep-run")).toMatchObject({
			event: "renown_gauntlet_wave",
			filters: { wave: "15" },
			goal: 1,
			title: "Deep run",
		});
		expect(GAUNTLET_EVENTS.perkPicked).toBe("renown_perk_picked");
		for (const row of GAUNTLET_CONTRACTS) {
			expect(ALWAYS_TRACKED_CONTRACTS).toContain(row);
		}
	});
});
