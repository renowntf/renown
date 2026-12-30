import { describe, expect, test } from "bun:test";

import {
	AOT_BLOCKED_MAPS,
	AOT_BOOK_ROUTES,
	AOT_MAP_POOL,
	AOT_POOL_MAPS,
	AOT_POOL_ROUTES,
	AOT_ROUTES,
	aotExpeditionContractId,
	CONTRACTS,
	EVERY_AOT_ROUTE,
	findMapById,
	findMissionWaves,
	getPlaylistState,
	isSmissmasMap,
	MAPS,
} from "../src/index";

// The AOT map pool (aot-map-pool.ts, issue #164): every normal map with its
// status, and what the pool puts in the rest of the game data.

const NOW = new Date("2026-12-20T10:00:00.000Z");

describe("the AOT map pool", () => {
	test("lists each normal map once, and no MvM map", () => {
		const ids = AOT_MAP_POOL.map((map) => map.mapId);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids.filter((id) => id.startsWith("mvm_"))).toEqual([]);
		expect(AOT_POOL_MAPS.length + AOT_BLOCKED_MAPS.length).toBe(ids.length);
	});

	test("every map out of the pool says why", () => {
		for (const map of AOT_BLOCKED_MAPS) {
			expect(map.reason?.length ?? 0).toBeGreaterThan(0);
		}
		for (const map of AOT_POOL_MAPS) {
			expect(map.reason).toBeNull();
		}
	});

	test("no two maps share a name on the site", () => {
		const labels = AOT_MAP_POOL.map((map) => map.label);
		expect(new Set(labels).size).toBe(labels.length);
		expect(
			AOT_MAP_POOL.find((map) => map.mapId === "koth_harvest_final")?.label
		).toBe("Harvest");
	});

	test("every map in the pool has a route, a map entry and a daily contract", () => {
		for (const map of AOT_POOL_MAPS) {
			const route = EVERY_AOT_ROUTE.find((entry) => entry.mapId === map.mapId);
			expect(route).toBeDefined();
			expect(findMapById(map.mapId)?.source).toBe("standard");
			expect(MAPS.some((entry) => entry.id === map.mapId)).toBe(true);
			if (route) {
				expect(
					CONTRACTS.some(
						(contract) => contract.id === aotExpeditionContractId(route)
					)
				).toBe(true);
				expect(findMissionWaves(route.popfile)).toBe(route.waves);
			}
		}
	});

	test("a map with the shared contract has no stamp nobody could fill", () => {
		const own = AOT_BOOK_ROUTES.map(aotExpeditionContractId);
		expect(own.filter((id) => id.startsWith("daily-aot-pool-"))).toEqual([]);
		for (const id of ["cp_badlands", "koth_fjord"]) {
			expect(AOT_BOOK_ROUTES.some((route) => route.mapId === id)).toBe(true);
		}
	});

	test("a pool route runs its map's shared AOT mission", () => {
		for (const route of AOT_POOL_ROUTES) {
			const map = AOT_POOL_MAPS.find((entry) => entry.mapId === route.mapId);
			expect(route.popfile).toBe(`${route.mapId}_${map?.mission}`);
			expect(route.sourceUrl.endsWith(`/${map?.mission}.pop`)).toBe(true);
			expect(AOT_ROUTES.some((entry) => entry.mapId === route.mapId)).toBe(
				false
			);
		}
	});

	test("each day's Expeditions are an MvM map and a normal map", () => {
		for (let day = 0; day < 60; day += 1) {
			const { entries } = getPlaylistState(
				"expeditions",
				new Date(NOW.getTime() + day * 86_400_000)
			).current;
			const normal = entries.filter((entry) => entry.aotRouteId !== null);
			expect(entries.length).toBe(2);
			expect(normal.length).toBe(1);
		}
	});

	test("Expeditions reach the pool's maps over the weeks", () => {
		const seen = new Set<string>();
		for (let day = 0; day < 400; day += 1) {
			const state = getPlaylistState(
				"expeditions",
				new Date(NOW.getTime() + day * 86_400_000)
			);
			for (const entry of state.current.entries) {
				seen.add(entry.mapId);
			}
		}
		// A Smissmas map is there for its season only (smissmas-maps.test.ts).
		for (const map of AOT_POOL_MAPS.filter((it) => !isSmissmasMap(it.mapId))) {
			expect(seen.has(map.mapId)).toBe(true);
		}
	});
});
