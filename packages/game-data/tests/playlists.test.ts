import { describe, expect, test } from "bun:test";

import {
	getDailyExpeditionRotations,
	getPlaylistNextMap,
	getPlaylistState,
	getPlaylistStates,
	getPortalSnapshot,
	getWeeklyMissionRotations,
	isExpeditionAotMap,
	isModifierId,
	isPlaylistId,
	MAPS,
	MODIFIERS,
	MVM_MISSIONS,
	PLAYLIST_IDS,
	PLAYLISTS,
	partyFit,
	playlistById,
	playlistPickDate,
	playlistWindowBounds,
	STOCK_TEAM_SIZE,
	teamSize,
} from "../src/index";

// Thursday 27 Nov 2026, 10:30 UTC.
const NOW = new Date("2026-11-27T10:30:00.000Z");
const MAP_IDS = new Set<string>(MAPS.map((map) => map.id));
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

describe("playlist windows", () => {
	test("weekly windows start on Tuesday at 5 pm SGT", () => {
		const { endsAt, startsAt } = playlistWindowBounds(
			playlistById("missions"),
			NOW
		);
		expect(startsAt.toISOString()).toBe("2026-11-24T09:00:00.000Z");
		expect(startsAt.getUTCDay()).toBe(2);
		expect(endsAt.toISOString()).toBe("2026-12-01T09:00:00.000Z");
	});

	test("a Tuesday opens a new week at 09:00 UTC, not before", () => {
		const before = playlistWindowBounds(
			playlistById("missions"),
			new Date("2026-12-01T08:59:00.000Z")
		);
		expect(before.startsAt.toISOString()).toBe("2026-11-24T09:00:00.000Z");
		const { startsAt } = playlistWindowBounds(
			playlistById("missions"),
			new Date("2026-12-01T09:00:00.000Z")
		);
		expect(startsAt.toISOString()).toBe("2026-12-01T09:00:00.000Z");
	});

	test("daily windows run from 5 pm SGT to 5 pm SGT", () => {
		const { endsAt, startsAt } = playlistWindowBounds(
			playlistById("expeditions"),
			NOW
		);
		expect(startsAt.toISOString()).toBe("2026-11-27T09:00:00.000Z");
		expect(endsAt.toISOString()).toBe("2026-11-28T09:00:00.000Z");
		const early = playlistWindowBounds(
			playlistById("expeditions"),
			new Date("2026-11-27T08:00:00.000Z")
		);
		expect(early.startsAt.toISOString()).toBe("2026-11-26T09:00:00.000Z");
	});

	test("a daily window picks with the UTC day it ends on", () => {
		const expeditions = playlistById("expeditions");
		const early = playlistWindowBounds(
			expeditions,
			new Date("2026-11-27T08:00:00.000Z")
		);
		expect(dayOf(playlistPickDate(expeditions, early))).toBe("2026-11-27");
		const late = playlistWindowBounds(expeditions, NOW);
		expect(dayOf(playlistPickDate(expeditions, late))).toBe("2026-11-28");
		const missions = playlistById("missions");
		const week = playlistWindowBounds(missions, NOW);
		expect(playlistPickDate(missions, week)).toBe(week.startsAt);
	});

	test("Raid, Escort and Invasion turn over daily, keyed by that day", () => {
		for (const id of ["raid", "escort", "invasion"] as const) {
			const state = getPlaylistState(id, NOW);
			expect(state.playlist.cadence).toBe("daily");
			expect(state.current.key).toBe("2026-11-28");
			expect(state.next.key).toBe("2026-11-29");
		}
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
		expect(states.map((state) => state.playlist.id)).toEqual([...PLAYLIST_IDS]);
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

	test("missions match the rotation board, expeditions keep to their map pool", () => {
		const missions = getPlaylistState("missions", NOW);
		expect(missions.current.entries.map((entry) => entry.mapId)).toEqual(
			getWeeklyMissionRotations(NOW).map((rotation) => rotation.map.id)
		);
		expect(missions.current.entries.map((entry) => entry.contractId)).toEqual(
			getWeeklyMissionRotations(NOW).map((rotation) => rotation.mission.id)
		);
		// The board's daily Expeditions draw from the whole rotation pool; the
		// playlist only from the Expedition map pool (expeditions.ts): stock
		// MvM maps and normal maps that pass the AOT suite.
		const expeditions = getPlaylistState("expeditions", NOW);
		const mapIds = expeditions.current.entries.map((entry) => entry.mapId);
		expect(mapIds).toHaveLength(getDailyExpeditionRotations(NOW).length);
		expect(new Set(mapIds).size).toBe(mapIds.length);
		for (const mapId of mapIds) {
			expect(
				isExpeditionAotMap(mapId) ||
					MVM_MISSIONS.some((mission) => mission.mapId === mapId)
			).toBe(true);
		}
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
		const rolled = elite.current.modifiers.filter((id) => id !== "big_squad");
		expect(rolled).toHaveLength(2);
		expect(new Set(rolled).size).toBe(2);
		for (const entry of elite.current.entries) {
			expect(["advanced", "expert", "nightmare"]).toContain(
				entry.difficulty ?? ""
			);
		}
		// The same all week (to Monday 30 Nov), new from Tuesday 1 Dec.
		const monday = getPlaylistState(
			"elite",
			new Date("2026-11-30T10:30:00.000Z")
		);
		expect(monday.current.modifiers).toEqual(elite.current.modifiers);
		expect(monday.current.entries).toEqual(elite.current.entries);
		const nextWeek = getPlaylistState(
			"elite",
			new Date("2026-12-01T10:30:00.000Z")
		);
		expect(nextWeek.current.modifiers).not.toEqual(elite.current.modifiers);
		expect(elite.playlist.cadence).toBe("weekly");
		expect(elite.current.key).toBe("week-2968");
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
		expect(byMap.entry).toEqual(
			entries[1 % entries.length] as (typeof entries)[number]
		);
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

describe("Big Squad and party sizes", () => {
	const rulesOf = (
		id: "missions" | "expeditions" | "blitz" | "elite",
		at = NOW
	) => {
		const state = getPlaylistState(id, at);
		return {
			label: state.playlist.label,
			maxPlayers: state.playlist.maxPlayers,
			minPlayers: state.playlist.minPlayers,
			modifiers: state.current.modifiers,
		};
	};

	test("Big Squad is a modifier: no playlist runs it every window", () => {
		for (const id of ["missions", "expeditions"] as const) {
			let withIt = 0;
			let without = 0;
			for (let day = 0; day < 56; day += 1) {
				const at = new Date(NOW.getTime() + day * 86_400_000);
				const rules = rulesOf(id, at);
				if (rules.modifiers.includes("big_squad")) {
					withIt += 1;
					expect(teamSize(rules)).toBe(10);
				} else {
					without += 1;
					expect(teamSize(rules)).toBe(STOCK_TEAM_SIZE);
				}
			}
			expect(without).toBeGreaterThan(0);
			expect(withIt).toBeGreaterThan(0);
		}
	});

	test("Blitz never runs Big Squad, so it stays a team of 6", () => {
		for (let hour = 0; hour < 48; hour += 2) {
			const at = new Date(NOW.getTime() + hour * 3_600_000);
			expect(getPlaylistState("blitz", at).current.modifiers).not.toContain(
				"big_squad"
			);
			expect(teamSize(rulesOf("blitz", at))).toBe(STOCK_TEAM_SIZE);
		}
	});

	test("Elite Ops runs Big Squad every other week", () => {
		const thisWeek = getPlaylistState("elite", NOW).current.modifiers;
		const nextWeek = getPlaylistState(
			"elite",
			new Date("2026-12-01T10:30:00.000Z")
		).current.modifiers;
		expect(thisWeek.includes("big_squad")).not.toBe(
			nextWeek.includes("big_squad")
		);
	});

	test("a party of 7 to 10 fits only a Big Squad window", () => {
		const blitz = rulesOf("blitz");
		expect(partyFit(blitz, 6).ok).toBe(true);
		const seven = partyFit(blitz, 7);
		expect(seven.ok).toBe(false);
		expect(seven.problem).toBe("too_big");
		const missions = { ...rulesOf("missions"), modifiers: ["big_squad"] };
		expect(partyFit(missions, 10).ok).toBe(true);
		expect(partyFit(missions, 11).problem).toBe("too_big");
		const missionsStock = { ...rulesOf("missions"), modifiers: [] };
		expect(partyFit(missionsStock, 7).problem).toBe("needs_big_squad");
		const eliteStock = {
			label: "Elite Ops",
			maxPlayers: 10,
			minPlayers: 3,
			modifiers: ["hardcore"],
		};
		expect(partyFit(eliteStock, 8).problem).toBe("needs_big_squad");
		expect(partyFit({ ...eliteStock, modifiers: ["big_squad"] }, 8).ok).toBe(
			true
		);
	});

	test("a party under the minimum still queues and the queue fills it", () => {
		const elite = {
			label: "Elite Ops",
			maxPlayers: 10,
			minPlayers: 3,
			modifiers: [],
		};
		expect(partyFit(elite, 1)).toMatchObject({ fillFromQueue: 2, ok: true });
		expect(partyFit(elite, 3).fillFromQueue).toBe(0);
	});
});
