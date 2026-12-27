import { describe, expect, test } from "bun:test";

import {
	getPlaylistNextMap,
	getPlaylistState,
	getPlaylistStates,
	isModifierId,
	isPlaylistId,
	modifierById,
	MVM_MISSIONS,
	NAMED_BY_SERVER_PLAYLISTS,
	OBJECTIVE_CONTRACTS,
	PLAYLIST_ID_ORDER,
	PLAYLIST_IDS,
	playlistById,
	serverRunsPlaylist,
	TEAM_OBJECTIVE_EVENTS,
} from "../src/index";
import type { PlaylistObjective } from "../src/playlist-ids";

// The playlists with an objective of their own, named as the playlist is.
const OBJECTIVES: readonly PlaylistObjective[] = [
	"raid",
	"escort",
	"gauntlet",
	"civilian",
	"fort",
];

// Tuesday 1 Dec 2026 and the 13 days after it.
const DAYS = Array.from(
	{ length: 14 },
	(_, day) => new Date(Date.UTC(2026, 11, 1 + day, 10, 30))
);
const STOCK_MAP_IDS = new Set(MVM_MISSIONS.map((mission) => mission.mapId));
const dayIndexOf = (date: Date) => Math.floor(date.getTime() / 86_400_000);
// A daily window runs 09:00 to 09:00 UTC and picks with the day it ends on.
const pickDayOf = (date: Date) =>
	dayIndexOf(new Date(date.getTime() - 9 * 3_600_000)) + 1;
// Ten Tuesdays from 1 Dec 2026, at midday.
const WEEKS = Array.from(
	{ length: 10 },
	(_, week) => new Date(Date.UTC(2026, 11, 1 + week * 7, 12, 0))
);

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
			"civilian",
			"fort",
		]);
		expect([...PLAYLIST_ID_ORDER]).toEqual([...PLAYLIST_IDS]);
		expect(isPlaylistId("raid")).toBe(true);
		expect(isPlaylistId("escort")).toBe(true);
	});

	test("carry their objective; the other playlists carry none", () => {
		for (const id of PLAYLIST_IDS) {
			const playlist = playlistById(id);
			const objective = OBJECTIVES.find((own) => own === id) ?? "none";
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
		for (const date of WEEKS) {
			const raid = getPlaylistState("raid", date).current.entries;
			const escort = getPlaylistState("escort", date).current.entries;
			// The same day's Expedition maps.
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

	test("keep their maps all day and change them from day to day", () => {
		const picks = (id: "raid" | "escort", dates: readonly Date[]) =>
			dates.map((date) =>
				getPlaylistState(id, date)
					.current.entries.map((entry) => entry.popfile)
					.join(",")
			);
		// 1 Dec 10:30 UTC to 2 Dec 08:30 UTC is one window, 5 pm to 5 pm SGT.
		const sameWindow = [
			new Date(Date.UTC(2026, 11, 1, 10, 30)),
			new Date(Date.UTC(2026, 11, 1, 23, 0)),
			new Date(Date.UTC(2026, 11, 2, 8, 30)),
		];
		for (const id of ["raid", "escort"] as const) {
			expect(new Set(picks(id, sameWindow)).size).toBe(1);
			expect(new Set(picks(id, DAYS)).size).toBeGreaterThan(7);
			const state = getPlaylistState(id, DAYS[0] as Date);
			expect(state.current.key).toBe("2026-12-02");
			expect(state.current.startsAt).toBe("2026-12-01T09:00:00.000Z");
			expect(
				Date.parse(state.current.endsAt) - Date.parse(state.current.startsAt)
			).toBe(86_400_000);
		}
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
		for (const date of [...DAYS, ...WEEKS]) {
			const odd = pickDayOf(date) % 2 === 1;
			const raid = getPlaylistState("raid", date).current.modifiers;
			const escort = getPlaylistState("escort", date).current.modifiers;
			expect(raid.includes("no_respawn")).toBe(odd);
			expect(escort.includes("no_respawn")).toBe(!odd);
			for (const modifiers of [raid, escort]) {
				// Big Squad is a modifier: even days only.
				expect(modifiers.includes("big_squad")).toBe(!odd);
				expect(modifiers.every(isModifierId)).toBe(true);
				// The Bot Multiplier at Expedition levels: odd days only.
				const bots = modifiers.filter((id) => id.startsWith("bots_"));
				expect(bots).toHaveLength(odd ? 1 : 0);
				for (const id of bots) {
					expect(["bots_2x", "bots_3x"]).toContain(id);
				}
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

describe("Civilian and Defend the Fort playlists", () => {
	const HOLD_OUT = ["civilian", "fort"] as const;

	test("are Expeditions with an 8 minute objective", () => {
		expect(playlistById("civilian")).toMatchObject({
			accent: "gold",
			cadence: "daily",
			durationLabel: "8 min",
			label: "Civilian",
			mode: "expedition",
			tagline: "Keep all three Engineers alive",
			xpMultiplier: 1.25,
		});
		expect(playlistById("fort")).toMatchObject({
			accent: "red",
			cadence: "daily",
			durationLabel: "8 min",
			label: "Defend the Fort",
			mode: "expedition",
			tagline: "Hold the line at the hatch",
			xpMultiplier: 1.25,
		});
	});

	test("run 2 stock maps a day, on other maps than the modes they avoid", () => {
		const mapsOf = (id: "raid" | "escort" | (typeof HOLD_OUT)[number]) =>
			WEEKS.map((date) =>
				getPlaylistState(id, date).current.entries.map((entry) => entry.mapId)
			);
		const [raid, escort, civilian, fort] = [
			mapsOf("raid"),
			mapsOf("escort"),
			mapsOf("civilian"),
			mapsOf("fort"),
		];
		WEEKS.forEach((_, week) => {
			const own = civilian[week] ?? [];
			const holds = fort[week] ?? [];
			expect(new Set(own).size).toBe(2);
			expect(new Set(holds).size).toBe(2);
			for (const mapId of own) {
				expect(STOCK_MAP_IDS.has(mapId)).toBe(true);
				expect(raid[week]).not.toContain(mapId);
				expect(escort[week]).not.toContain(mapId);
				expect(holds).not.toContain(mapId);
			}
		});
	});

	test("a pool of one map still fills both", () => {
		const config = {
			enabledMapIds: ["mvm_decoy"],
			enabledMissionIds: ["mvm_decoy"],
		};
		for (const id of HOLD_OUT) {
			const { entries } = getPlaylistState(id, DAYS[0] as Date, config).current;
			expect(entries.map((entry) => entry.popfile)).toEqual(["mvm_decoy"]);
		}
	});

	test("say what to hold in the subtitle, and take turns with No Respawns", () => {
		for (const date of DAYS) {
			const civilian = getPlaylistState("civilian", date).current;
			const fort = getPlaylistState("fort", date).current;
			for (const entry of civilian.entries) {
				expect(entry.subtitle).toBe(`3 Engineers · ${entry.mapLabel}`);
			}
			for (const entry of fort.entries) {
				expect(entry.subtitle).toBe(`Hold 8 min · ${entry.mapLabel}`);
			}
			const odd = pickDayOf(date) % 2 === 1;
			expect(civilian.modifiers.includes("no_respawn")).toBe(!odd);
			expect(fort.modifiers.includes("no_respawn")).toBe(odd);
		}
	});

	test("only go to a server whose plugin names them", () => {
		expect([...NAMED_BY_SERVER_PLAYLISTS]).toEqual([...HOLD_OUT]);
		for (const id of HOLD_OUT) {
			expect(serverRunsPlaylist(id, undefined)).toBe(false);
			expect(serverRunsPlaylist(id, "missions,raid")).toBe(false);
			expect(serverRunsPlaylist(id, `missions,${id}`)).toBe(true);
		}
		// Every older playlist runs on every build, and so does AOT.
		expect(serverRunsPlaylist("raid", undefined)).toBe(true);
		expect(serverRunsPlaylist("aot", undefined)).toBe(true);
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
