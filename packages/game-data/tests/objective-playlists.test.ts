import { describe, expect, test } from "bun:test";

import {
	getPlaylistNextMap,
	getPlaylistState,
	getPlaylistStates,
	isModifierId,
	isPlaylistId,
	modifierById,
	MVM_MISSIONS,
	OBJECTIVE_CONTRACTS,
	PLAYLIST_ID_ORDER,
	PLAYLIST_IDS,
	playlistById,
	TEAM_OBJECTIVE_EVENTS,
} from "../src/index";

// Tuesday 1 Dec 2026 and the 13 days after it.
const DAYS = Array.from(
	{ length: 14 },
	(_, day) => new Date(Date.UTC(2026, 11, 1 + day, 10, 30))
);
const STOCK_MAP_IDS = new Set(MVM_MISSIONS.map((mission) => mission.mapId));
const dayIndexOf = (date: Date) => Math.floor(date.getTime() / 86_400_000);

describe("Raid and Escort playlists", () => {
	test("join the playlists in the plugin's order", () => {
		expect([...PLAYLIST_IDS]).toEqual([
			"missions",
			"expeditions",
			"blitz",
			"elite",
			"raid",
			"escort",
			"invasion",
			"gauntlet",
		]);
		expect([...PLAYLIST_ID_ORDER]).toEqual([...PLAYLIST_IDS]);
		expect(isPlaylistId("raid")).toBe(true);
		expect(isPlaylistId("escort")).toBe(true);
	});

	test("carry their objective; the other playlists carry none", () => {
		for (const id of PLAYLIST_IDS) {
			const playlist = playlistById(id);
			const objective =
				id === "raid" ||
				id === "escort" ||
				id === "invasion" ||
				id === "gauntlet"
					? id
					: "none";
			expect(playlist.objective).toBe(objective);
			for (const entry of getPlaylistState(id, DAYS[0] as Date).current
				.entries) {
				expect(entry.objective).toBe(objective);
			}
		}
		const raid = playlistById("raid");
		expect(raid).toMatchObject({
			accent: "orange",
			cadence: "daily",
			durationLabel: "10 min",
			label: "Raid",
			maxPlayers: 10,
			minPlayers: 1,
			mode: "expedition",
			tagline: "Take every point before time runs out",
			xpMultiplier: 1.25,
		});
		expect(playlistById("escort")).toMatchObject({
			accent: "purple",
			label: "Escort",
			mode: "expedition",
			tagline: "Protect the Civilian",
			xpMultiplier: 1.25,
		});
	});

	test("run 2 stock maps a day, never the same map in both", () => {
		for (const date of DAYS) {
			const raid = getPlaylistState("raid", date).current.entries;
			const escort = getPlaylistState("escort", date).current.entries;
			const expeditions = getPlaylistState("expeditions", date).current.entries;
			expect(raid).toHaveLength(2);
			expect(escort).toHaveLength(2);
			const raidMaps = raid.map((entry) => entry.mapId);
			const escortMaps = escort.map((entry) => entry.mapId);
			expect(new Set(raidMaps).size).toBe(2);
			expect(new Set(escortMaps).size).toBe(2);
			for (const entry of [...raid, ...escort]) {
				expect(STOCK_MAP_IDS.has(entry.mapId)).toBe(true);
				expect(entry.mode).toBe("expedition");
				expect(entry.workshopId).toBeNull();
				expect(raidMaps.includes(entry.mapId)).toBe(entry.objective === "raid");
			}
			// Seven stock maps: room for both away from the Expedition maps.
			for (const entry of expeditions) {
				expect([...raidMaps, ...escortMaps]).not.toContain(entry.mapId);
			}
		}
	});

	test("change maps from day to day on their own seeds", () => {
		const picks = (id: "raid" | "escort") =>
			DAYS.map((date) =>
				getPlaylistState(id, date)
					.current.entries.map((entry) => entry.popfile)
					.join(",")
			);
		expect(new Set(picks("raid")).size).toBeGreaterThan(7);
		expect(new Set(picks("escort")).size).toBeGreaterThan(7);
	});

	test("a pool of one map still fills both, with the same map", () => {
		const config = {
			enabledMapIds: ["mvm_decoy"],
			enabledMissionIds: ["mvm_decoy"],
		};
		const date = DAYS[0] as Date;
		for (const id of ["raid", "escort"] as const) {
			const entries = getPlaylistState(id, date, config).current.entries;
			expect(entries.map((entry) => entry.popfile)).toEqual(["mvm_decoy"]);
		}
	});

	test("No Respawns: Raid on odd days, Escort on even days", () => {
		for (const date of DAYS) {
			const odd = dayIndexOf(date) % 2 === 1;
			const raid = getPlaylistState("raid", date).current.modifiers;
			const escort = getPlaylistState("escort", date).current.modifiers;
			expect(raid.includes("no_respawn")).toBe(odd);
			expect(escort.includes("no_respawn")).toBe(!odd);
			for (const modifiers of [raid, escort]) {
				expect(modifiers).toContain("big_squad");
				expect(modifiers.every(isModifierId)).toBe(true);
				// The Bot Multiplier rolls on odd days, as in Expeditions.
				const bots = modifiers.filter((id) => id.startsWith("bots_"));
				expect(bots.length).toBeLessThanOrEqual(odd ? 1 : 0);
			}
		}
		expect(modifierById("no_respawn")).toMatchObject({
			label: "No Respawns",
			short: "Revives only",
		});
	});

	test("subtitles count points and legs", () => {
		const date = DAYS[0] as Date;
		for (const entry of getPlaylistState("raid", date).current.entries) {
			expect(entry.subtitle).toBe(`5 points · ${entry.mapLabel}`);
		}
		for (const entry of getPlaylistState("escort", date).current.entries) {
			expect(entry.subtitle).toBe(`3 legs · ${entry.mapLabel}`);
		}
	});

	test("the next map answer carries the objective", () => {
		const date = DAYS[0] as Date;
		const raid = getPlaylistNextMap("raid", date);
		expect(raid).toMatchObject({
			mode: "expedition",
			objective: "raid",
			playlistId: "raid",
			xpMultiplier: 1.25,
		});
		expect(raid.entry.objective).toBe("raid");
		const entries = getPlaylistState("escort", date).current.entries;
		const second = getPlaylistNextMap("escort", date, {
			popfile: entries[0]?.popfile,
		});
		expect(second.objective).toBe("escort");
		expect(second.entry).toEqual(entries[1] as (typeof entries)[number]);
		expect(getPlaylistNextMap("expeditions", date).objective).toBe("none");
	});

	test("admin can turn them off like any playlist", () => {
		const states = getPlaylistStates(DAYS[0] as Date, {
			enabledPlaylistIds: ["escort", "missions"],
		});
		expect(states.map((state) => state.playlist.id)).toEqual([
			"missions",
			"escort",
		]);
	});
});

describe("Raid and Escort contracts", () => {
	test("count the four team objective events for every merc", () => {
		const byObjective = new Map(
			OBJECTIVE_CONTRACTS.map((row) => [row.filters?.objective, row])
		);
		expect(byObjective.get(TEAM_OBJECTIVE_EVENTS.raidPoint)).toMatchObject({
			goal: 15,
			title: "Point by point",
		});
		expect(byObjective.get(TEAM_OBJECTIVE_EVENTS.raidClear)).toMatchObject({
			goal: 3,
			title: "Raid cleared",
		});
		expect(byObjective.get(TEAM_OBJECTIVE_EVENTS.escortLeg)).toMatchObject({
			goal: 9,
			title: "Safe passage",
		});
		expect(byObjective.get(TEAM_OBJECTIVE_EVENTS.escortClear)).toMatchObject({
			goal: 3,
			title: "Civilian protection",
		});
		for (const row of OBJECTIVE_CONTRACTS) {
			expect(row).toMatchObject({
				actorField: "all",
				actorType: "index",
				cadence: "loop",
				event: "renown_team_objective",
				mode: "expedition",
			});
		}
	});
});
