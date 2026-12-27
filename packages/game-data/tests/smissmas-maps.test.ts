import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	AOT_MAP_POOL,
	DEFAULT_ADMIN_CONFIG,
	getPlaylistState,
	isAotPoolMap,
	isMapInSeason,
	isSmissmasMap,
	SMISSMAS_MAP_IDS,
} from "../src/index";

// The Smissmas maps (smissmas-maps.ts, issue #2): in the rotation only with
// their files, and only while Smissmas is on.

const MANIFEST = readFileSync(
	join(import.meta.dir, "../../../tools/tf-assets/manifest.txt"),
	"utf8"
);
const DAY_MS = 86_400_000;
const MAP = "koth_fjord";
const at = (iso: string) => new Date(iso);

describe("the Smissmas maps", () => {
	test("each is in the AOT map pool's list, under TF2's own name", () => {
		const labels = SMISSMAS_MAP_IDS.map(
			(id) => AOT_MAP_POOL.find((map) => map.mapId === id)?.label
		);
		expect(labels).toEqual([
			"Outpost",
			"Snowbank",
			"Fjord",
			"Permafrost",
			"Sawtooth",
		]);
	});

	test("one that passes has its nav mesh in the servers' file list", () => {
		const missing = SMISSMAS_MAP_IDS.filter(
			(id) => isAotPoolMap(id) && !MANIFEST.includes(`  game/tf/maps/${id}.nav`)
		);
		expect(missing).toEqual([]);
	});

	test("they join at a daily turn and leave with the season", () => {
		const open = (iso: string) =>
			isMapInSeason(MAP, [at(iso)], DEFAULT_ADMIN_CONFIG);
		expect(open("2026-12-28T08:59:59.999Z")).toBe(false);
		expect(open("2026-12-28T09:00:00.000Z")).toBe(true);
		expect(open("2027-01-07T23:59:59.999Z")).toBe(true);
		expect(open("2027-01-08T00:00:00.000Z")).toBe(false);
	});

	test("a week that began before they joined keeps its maps", () => {
		const week = (from: string, to: string) =>
			isMapInSeason(MAP, [at(from), at(to)], DEFAULT_ADMIN_CONFIG);
		expect(week("2026-12-22T09:00:00.000Z", "2026-12-29T08:59:59.999Z")).toBe(
			false
		);
		expect(week("2026-12-29T09:00:00.000Z", "2027-01-05T08:59:59.999Z")).toBe(
			true
		);
	});

	test("a week that runs past the last day is out", () => {
		const week = [
			at("2027-01-05T09:00:00.000Z"),
			at("2027-01-12T08:59:59.999Z"),
		];
		expect(isMapInSeason(MAP, week, DEFAULT_ADMIN_CONFIG)).toBe(false);
		expect(isMapInSeason("cp_badlands", week, DEFAULT_ADMIN_CONFIG)).toBe(true);
	});

	test("Admin's Smissmas dates and switch move the season", () => {
		const day = [at("2027-01-10T12:00:00.000Z")];
		expect(
			isMapInSeason(MAP, day, {
				tunables: { smissmas: { endDate: "2027-01-12" } },
			})
		).toBe(true);
		expect(
			isMapInSeason(MAP, [at("2026-12-30T12:00:00.000Z")], {
				tunables: { smissmas: { theme: "off" } },
			})
		).toBe(false);
	});

	test("every Expedition day of the season has one, each in turn", () => {
		const start = Date.parse("2026-12-28T10:00:00.000Z");
		const passing = SMISSMAS_MAP_IDS.filter(isAotPoolMap);
		expect(passing.length).toBeGreaterThan(0);
		const seen: string[] = [];
		for (let day = 0; day < 10; day += 1) {
			const { current } = getPlaylistState(
				"expeditions",
				new Date(start + day * DAY_MS)
			);
			const maps = current.entries.map((entry) => entry.mapId);
			expect(maps).toHaveLength(2);
			expect(new Set(maps).size).toBe(2);
			expect(maps.filter(isSmissmasMap)).toHaveLength(1);
			seen.push(...maps.filter(isSmissmasMap));
		}
		expect(new Set(seen.slice(0, passing.length))).toEqual(new Set(passing));
	});

	test("no window has one that did not pass, or after the season", () => {
		const start = Date.parse("2026-11-20T10:00:00.000Z");
		for (const id of ["expeditions", "gauntlet"] as const) {
			for (let day = 0; day < 80; day += 1) {
				const { current } = getPlaylistState(
					id,
					new Date(start + day * DAY_MS)
				);
				const maps = current.entries
					.map((entry) => entry.mapId)
					.filter(isSmissmasMap);
				expect(maps.filter((mapId) => !isAotPoolMap(mapId))).toEqual([]);
				if (
					current.startsAt < "2026-12-28T09" ||
					current.startsAt >= "2027-01-08"
				) {
					expect(maps).toEqual([]);
				}
			}
		}
	});
});
