import { describe, expect, test } from "bun:test";

import {
	ALWAYS_TRACKED_CONTRACTS,
	getPlaylistNextMap,
	getPlaylistState,
	INVASION_CONTRACTS,
	INVASION_DAILY_MISSIONS,
	INVASION_DIFFICULTIES,
	INVASION_EVENTS,
	INVASION_PLAYLIST,
	invasionMissions,
	isPlaylistId,
	MVM_MISSIONS,
	playlistById,
	playlistOf,
} from "../src/index";

// Tuesday 1 Dec 2026 after 5 pm SGT, and the next day's window.
const DAY = new Date(Date.UTC(2026, 11, 1, 12, 0));
const NEXT_DAY = new Date(Date.UTC(2026, 11, 2, 12, 0));
const POPFILES = new Map(
	MVM_MISSIONS.map((mission) => [mission.popfile, mission])
);

describe("Invasion playlist", () => {
	test("is a daily Expeditions-style playlist played as the robots", () => {
		expect(isPlaylistId("invasion")).toBe(true);
		const playlist = playlistById("invasion");
		expect(playlist).toBe(INVASION_PLAYLIST);
		expect(playlist).toMatchObject({
			accent: "cyan",
			cadence: "daily",
			label: "Invasion",
			maxPlayers: 6,
			minPlayers: 1,
			mode: "rift",
			objective: "invasion",
			tagline: "Play the robots. Deploy the bomb.",
			xpMultiplier: 1.25,
		});
	});

	test("runs three Intermediate or Advanced stock missions on three maps", () => {
		const state = getPlaylistState("invasion", DAY);
		const entries = state.current.entries;
		expect(entries).toHaveLength(INVASION_DAILY_MISSIONS);
		expect(new Set(entries.map((entry) => entry.mapId)).size).toBe(
			entries.length
		);
		for (const entry of entries) {
			const mission = POPFILES.get(entry.popfile ?? "");
			expect(mission).toBeDefined();
			expect(
				mission ? INVASION_DIFFICULTIES.includes(mission.difficulty) : false
			).toBe(true);
			expect(entry).toMatchObject({
				mode: "rift",
				objective: "invasion",
				startWave: 1,
			});
			expect(entry.id).toBe(`invasion:${entry.popfile}`);
		}
		// The day's own picks, with no modifiers and no Big Squad.
		expect(state.current.modifiers).toEqual([]);
		// The same day as Expeditions.
		expect(state.current.startsAt).toBe(
			getPlaylistState("expeditions", DAY).current.startsAt
		);
		expect(state.next.startsAt).toBe(state.current.endsAt);
	});

	test("draws the same day the same way and a new day anew", () => {
		const first = invasionMissions(100, []).map((mission) => mission.popfile);
		expect(invasionMissions(100, []).map((mission) => mission.popfile)).toEqual(
			first
		);
		const days = new Set(
			Array.from({ length: 6 }, (_, day) =>
				invasionMissions(day, [])
					.map((mission) => mission.popfile)
					.join(",")
			)
		);
		expect(days.size).toBeGreaterThan(1);
		const now = getPlaylistState("invasion", DAY).current.entries;
		const later = getPlaylistState("invasion", NEXT_DAY).current.entries;
		expect(later.length).toBe(INVASION_DAILY_MISSIONS);
		expect(now.map((entry) => entry.popfile)).not.toEqual(
			later.map((entry) => entry.popfile)
		);
	});

	test("keeps to the enabled missions of its difficulties when there are some", () => {
		const enabled = MVM_MISSIONS.filter(
			(mission) => mission.difficulty === "advanced"
		).map((mission) => mission.popfile);
		for (const mission of invasionMissions(7, enabled)) {
			expect(enabled).toContain(mission.popfile);
		}
	});

	test("the next map carries the objective to the game server", () => {
		const next = getPlaylistNextMap("invasion", DAY);
		expect(next.objective).toBe("invasion");
		expect(next.entry.objective).toBe("invasion");
	});

	test("its runs have their own competitive board", () => {
		expect(playlistOf("invasion", "rift")).toBe("invasion");
	});
});

describe("Invasion contracts", () => {
	test("seed Special delivery and Hostile takeover on every game server", () => {
		const byId = new Map(INVASION_CONTRACTS.map((row) => [row.id, row]));
		expect(byId.get("invasion-special-delivery")).toMatchObject({
			event: INVASION_EVENTS.bombDeployed,
			goal: 10,
			mode: "rift",
			title: "Special delivery",
		});
		expect(byId.get("invasion-hostile-takeover")).toMatchObject({
			event: INVASION_EVENTS.defenderDestroyed,
			goal: 200,
			mode: "rift",
			title: "Hostile takeover",
		});
		for (const row of INVASION_CONTRACTS) {
			expect(ALWAYS_TRACKED_CONTRACTS).toContain(row);
		}
	});
});
