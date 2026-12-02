import { describe, expect, test } from "bun:test";

import {
	getDailyExpeditionRotations,
	getPlaylistNextMap,
	getPlaylistState,
	getPlaylistStates,
	getPortalSnapshot,
	getWeeklyMissionRotations,
	isModifierId,
	isPlaylistId,
	MAPS,
	MODIFIERS,
	PLAYLIST_IDS,
	PLAYLISTS,
	playlistById,
	playlistWindowBounds,
} from "../src/index";

// Thursday 27 Nov 2026, 10:30 UTC.
const NOW = new Date("2026-11-27T10:30:00.000Z");
const MAP_IDS = new Set<string>(MAPS.map((map) => map.id));

describe("playlist windows", () => {
	test("weekly windows start on the Tuesday reset", () => {
		const { endsAt, startsAt } = playlistWindowBounds(
			playlistById("missions"),
			NOW
		);
		expect(startsAt.toISOString()).toBe("2026-11-24T00:00:00.000Z");
		expect(startsAt.getUTCDay()).toBe(2);
		expect(endsAt.toISOString()).toBe("2026-12-01T00:00:00.000Z");
	});

	test("a Tuesday exactly at reset opens a new week", () => {
		const { startsAt } = playlistWindowBounds(
			playlistById("missions"),
			new Date("2026-12-01T00:00:00.000Z")
		);
		expect(startsAt.toISOString()).toBe("2026-12-01T00:00:00.000Z");
	});

	test("daily windows follow the reset hour", () => {
		const { endsAt, startsAt } = playlistWindowBounds(
			playlistById("expeditions"),
			NOW
		);
		expect(startsAt.toISOString()).toBe("2026-11-27T00:00:00.000Z");
		expect(endsAt.toISOString()).toBe("2026-11-28T00:00:00.000Z");
		const late = playlistWindowBounds(playlistById("expeditions"), NOW, {
			dailyExpeditionCount: 2,
			dailyResetHourUtc: 16,
			maxPlayers: 10,
			minPlayers: 1,
			rotationPool: "mixed",
			weeklyMissionCount: 5,
			weeklyResetDayUtc: 2,
		});
		expect(late.startsAt.toISOString()).toBe("2026-11-26T16:00:00.000Z");
	});

	test("blitz rotates every two hours", () => {
		const { endsAt, startsAt } = playlistWindowBounds(
			playlistById("blitz"),
			NOW
		);
		expect(startsAt.toISOString()).toBe("2026-11-27T10:00:00.000Z");
		expect(endsAt.toISOString()).toBe("2026-11-27T12:00:00.000Z");
	});
});

describe("playlist schedule", () => {
	const states = getPlaylistStates(NOW);

	test("every playlist has a current and a next window with real maps", () => {
		expect(states.map((state) => state.playlist.id)).toEqual([
			...PLAYLIST_IDS,
		]);
		for (const state of states) {
			for (const window of [state.current, state.next]) {
				expect(window.entries.length).toBeGreaterThan(0);
				for (const entry of window.entries) {
					expect(MAP_IDS.has(entry.mapId)).toBe(true);
					expect(entry.popfile).toBeTruthy();
					expect(entry.id.startsWith(`${state.playlist.id}:`)).toBe(true);
				}
				for (const modifier of window.modifiers) {
					expect(isModifierId(modifier)).toBe(true);
				}
			}
			expect(state.next.startsAt).toBe(state.current.endsAt);
		}
	});

	test("missions and expeditions match the existing rotation board", () => {
		const missions = getPlaylistState("missions", NOW);
		expect(missions.current.entries.map((entry) => entry.mapId)).toEqual(
			getWeeklyMissionRotations(NOW).map((rotation) => rotation.map.id)
		);
		expect(missions.current.entries.map((entry) => entry.contractId)).toEqual(
			getWeeklyMissionRotations(NOW).map((rotation) => rotation.mission.id)
		);
		const expeditions = getPlaylistState("expeditions", NOW);
		expect(expeditions.current.entries.map((entry) => entry.mapId)).toEqual(
			getDailyExpeditionRotations(NOW).map((rotation) => rotation.map.id)
		);
		expect(
			expeditions.current.entries.every((entry) => entry.mode === "expedition")
		).toBe(true);
	});

	test("blitz starts at the final three waves with one modifier", () => {
		const blitz = getPlaylistState("blitz", NOW);
		expect(blitz.current.modifiers).toHaveLength(1);
		for (const entry of blitz.current.entries) {
			expect(entry.waves).not.toBeNull();
			expect(entry.startWave).toBe(Math.max(1, (entry.waves ?? 0) - 2));
			expect(entry.startWave).toBeGreaterThan(1);
		}
		const later = getPlaylistState(
			"blitz",
			new Date("2026-11-27T12:00:00.000Z")
		);
		expect(later.current.key).not.toBe(blitz.current.key);
	});

	test("elite ops uses hard missions and two different modifiers", () => {
		const elite = getPlaylistState("elite", NOW);
		expect(elite.current.modifiers).toHaveLength(2);
		expect(new Set(elite.current.modifiers).size).toBe(2);
		for (const entry of elite.current.entries) {
			expect(["advanced", "expert", "nightmare"]).toContain(entry.difficulty ?? "");
		}
		const tomorrow = getPlaylistState(
			"elite",
			new Date("2026-11-28T10:30:00.000Z")
		);
		expect(tomorrow.current.modifiers).not.toEqual(elite.current.modifiers);
	});

	test("the schedule is the same for every caller at the same time", () => {
		expect(getPlaylistStates(NOW)).toEqual(states);
	});

	test("admin config can turn playlists off", () => {
		const only = getPlaylistStates(NOW, {
			enabledPlaylistIds: ["blitz", "missions"],
		});
		expect(only.map((state) => state.playlist.id)).toEqual([
			"missions",
			"blitz",
		]);
		expect(getPlaylistStates(NOW, { enabledPlaylistIds: [] })).toHaveLength(
			PLAYLISTS.length
		);
	});

	test("the portal snapshot carries the playlists", () => {
		expect(getPortalSnapshot(NOW).playlists).toEqual(states);
	});
});

describe("next map for a server", () => {
	test("cycles through the window and wraps around", () => {
		const missions = getPlaylistState("missions", NOW).current.entries;
		const first = getPlaylistNextMap("missions", NOW);
		expect(first.entry).toEqual(missions[0] as (typeof missions)[number]);
		let popfile = first.entry.popfile;
		const seen: string[] = [];
		for (let step = 0; step < missions.length; step++) {
			const next = getPlaylistNextMap("missions", NOW, { popfile });
			seen.push(next.entry.id);
			popfile = next.entry.popfile;
		}
		expect(seen.at(-1)).toBe(missions[0]?.id);
	});

	test("falls back to the map id and then to the top", () => {
		const entries = getPlaylistState("expeditions", NOW).current.entries;
		const byMap = getPlaylistNextMap("expeditions", NOW, {
			mapId: entries[0]?.mapId,
		});
		expect(byMap.entry).toEqual(entries[1 % entries.length] as (typeof entries)[number]);
		const unknown = getPlaylistNextMap("expeditions", NOW, {
			mapId: "pl_nowhere",
		});
		expect(unknown.entry).toEqual(entries[0] as (typeof entries)[number]);
	});

	test("carries the mode, modifiers and XP multiplier", () => {
		const blitz = getPlaylistNextMap("blitz", NOW);
		expect(blitz.mode).toBe("rift");
		expect(blitz.windowEndsAt).toBe("2026-11-27T12:00:00.000Z");
		const doubled = blitz.modifiers.includes("double_xp") ? 2 : 1;
		expect(blitz.xpMultiplier).toBe(1.25 * doubled);
		expect(getPlaylistNextMap("expeditions", NOW).mode).toBe("expedition");
		expect(getPlaylistNextMap("elite", NOW).xpMultiplier).toBe(1.5);
	});
});

describe("guards", () => {
	test("ids are validated", () => {
		expect(isPlaylistId("blitz")).toBe(true);
		expect(isPlaylistId("rift")).toBe(false);
		expect(isModifierId(MODIFIERS[0]?.id)).toBe(true);
		expect(isModifierId("moon_boots")).toBe(false);
	});
});
