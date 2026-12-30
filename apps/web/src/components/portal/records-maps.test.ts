import { describe, expect, test } from "bun:test";

import { findMapById } from "@renown/game-data";

import {
	MAPS_HREF,
	parseRecordsLocation,
	recordsHref,
} from "../records-routes";
import { blockedMapGroups, wallShelves } from "./records-map-data";

describe("the wall of maps", () => {
	test("has its own address, read back as the hub's Maps view", () => {
		const route = parseRecordsLocation(MAPS_HREF, "");
		expect(route).toEqual({
			kind: "hub",
			period: "all",
			track: null,
			view: "maps",
		});
		expect(recordsHref(route)).toBe(MAPS_HREF);
		expect(parseRecordsLocation("/records", "?view=maps")).toEqual(route);
	});

	test("a named map is still that map's profile", () => {
		expect(parseRecordsLocation("/records/map/mvm_decoy", "")).toEqual({
			kind: "map",
			mapId: "mvm_decoy",
		});
	});

	test("lists every map once, each with a mission and a profile", () => {
		const maps = wallShelves().flatMap((shelf) => shelf.maps);
		const ids = maps.map((map) => map.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids.length).toBeGreaterThan(20);
		for (const map of maps) {
			expect(map.missions.length).toBeGreaterThan(0);
			expect(map.waves).toBeGreaterThan(0);
			expect(findMapById(map.id)).toBeDefined();
		}
	});

	test("no map is both on the wall and out of the pool", () => {
		const wall = new Set(
			wallShelves().flatMap((shelf) => shelf.maps.map((map) => map.id))
		);
		const out = blockedMapGroups().flatMap((group) =>
			group.maps.map((map) => map.id)
		);
		expect(out.length).toBeGreaterThan(0);
		expect(out.filter((id) => wall.has(id))).toEqual([]);
	});

	test("keeps Valve's maps, the Workshop's and Attack on Teufort apart", () => {
		const shelves = wallShelves();
		expect(shelves.map((shelf) => shelf.id)).toEqual([
			"official",
			"community",
			"aot",
		]);
		const official = shelves[0]?.maps.map((map) => map.id) ?? [];
		expect(official).toContain("mvm_mannworks");
		expect(shelves[2]?.maps.map((map) => map.id)).toContain("ctf_2fort");
	});
});
