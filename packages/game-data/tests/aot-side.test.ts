import { describe, expect, test } from "bun:test";

import {
	AOT_ATTACK_MISSIONS_OPEN,
	AOT_MISSION_ROUTES,
	AOT_POOL_ROUTES,
	AOT_ROUTES,
	aotMissionSide,
	EVERY_AOT_ROUTE,
	findAotRouteSide,
	findPlaylistEntryIndex,
	getPlaylistStates,
	isAotSide,
	type PlaylistEntry,
} from "../src";

// Every AOT mission has a fixed side, Attack or Defend (issue #177): the
// game server sets it before the map loads and keeps it for the mission.
describe("AOT mission sides", () => {
	test("every AOT mission has a side", () => {
		for (const route of [...AOT_MISSION_ROUTES, ...EVERY_AOT_ROUTE]) {
			expect(`${route.id}: ${isAotSide(route.side)}`).toBe(`${route.id}: true`);
		}
	});

	test("a map with both sides has one entry per side", () => {
		const ids = AOT_MISSION_ROUTES.map((route) => route.id);
		expect(new Set(ids).size).toBe(ids.length);
		const byMap = new Map<string, Set<string>>();
		for (const route of AOT_MISSION_ROUTES) {
			const sides = byMap.get(route.mapId) ?? new Set();
			expect(sides.has(route.side)).toBe(false);
			sides.add(route.side);
			byMap.set(route.mapId, sides);
		}
		expect(byMap.get("cp_badlands")).toEqual(new Set(["defend", "attack"]));
	});

	test("the pool's Expedition routes are Defend", () => {
		for (const route of AOT_POOL_ROUTES) {
			expect(route.side).toBe("defend");
		}
	});

	test("Attack missions are offered now that the mercs are paid on BLU (#132)", () => {
		expect(AOT_ATTACK_MISSIONS_OPEN).toBe(true);
		const attack = AOT_MISSION_ROUTES.filter(
			(route) => route.side === "attack"
		);
		expect(attack.length).toBeGreaterThan(0);
		for (const route of attack) {
			expect(AOT_ROUTES).toContain(route);
		}
	});

	test("every playlist entry of an AOT mission carries its route's side", () => {
		for (const day of [0, 1, 2, 3, 4, 5, 6, 7, 14, 21]) {
			const date = new Date(Date.UTC(2026, 11, 17 + day, 12));
			for (const state of getPlaylistStates(date, {
				operation: {
					dailyExpeditionCount: 2,
					maxPlayers: 6,
					minPlayers: 1,
					rotationPool: "aot",
					weeklyMissionCount: 5,
				},
			})) {
				for (const entry of [...state.current.entries, ...state.next.entries]) {
					if (entry.aotRouteId) {
						expect(entry.aotSide).toBe(findAotRouteSide(entry.aotRouteId));
						// Invasion is the Attack side; Expeditions and the
						// Gauntlet keep to the pool's Defend routes.
						if (state.playlist.id === "invasion") {
							expect(entry.aotSide).toBe("attack");
						} else if (
							state.playlist.id === "expeditions" ||
							state.playlist.id === "gauntlet"
						) {
							expect(entry.aotSide).toBe("defend");
						}
					} else {
						expect(entry.aotSide).toBeNull();
					}
				}
			}
		}
	});
});

describe("the side of an AOT match", () => {
	test("an MvM map has no side; an AOT map is Defend unless it says Attack", () => {
		expect(aotMissionSide({ mapId: "mvm_rottenburg" })).toBeNull();
		expect(
			aotMissionSide({ aotSide: "attack", mapId: "mvm_mannworks" })
		).toBeNull();
		expect(aotMissionSide({ mapId: "cp_badlands" })).toBe("defend");
		expect(aotMissionSide({ aotSide: "nonsense", mapId: "ctf_2fort" })).toBe(
			"defend"
		);
		expect(aotMissionSide({ aotSide: "attack", mapId: "cp_badlands" })).toBe(
			"attack"
		);
	});

	test("the entry a server runs is found by popfile and side", () => {
		const entry = (id: string, aotSide: PlaylistEntry["aotSide"]) =>
			({
				aotSide,
				id,
				mapId: "cp_badlands",
				popfile: "aot_badlands",
			}) as PlaylistEntry;
		const mvm = {
			aotSide: null,
			id: "mvm",
			mapId: "mvm_decoy",
			popfile: "mvm_decoy",
		} as PlaylistEntry;
		const entries = [mvm, entry("defend", "defend"), entry("attack", "attack")];
		expect(
			findPlaylistEntryIndex(entries, {
				aotSide: "attack",
				popfile: "aot_badlands",
			})
		).toBe(2);
		expect(
			findPlaylistEntryIndex(entries, {
				aotSide: "defend",
				popfile: "aot_badlands",
			})
		).toBe(1);
		expect(findPlaylistEntryIndex(entries, { popfile: "aot_badlands" })).toBe(
			1
		);
		expect(
			findPlaylistEntryIndex(entries, {
				aotSide: "attack",
				mapId: "cp_badlands",
			})
		).toBe(2);
		expect(
			findPlaylistEntryIndex([mvm, entry("attack", "attack")], {
				popfile: "aot_badlands",
			})
		).toBe(1);
		expect(findPlaylistEntryIndex(entries, { mapId: "mvm_decoy" })).toBe(0);
		expect(findPlaylistEntryIndex(entries, {})).toBe(-1);
	});
});
