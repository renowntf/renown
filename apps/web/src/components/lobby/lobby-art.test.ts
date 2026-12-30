import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	type BackgroundSlot,
	COSMETIC_CATALOG,
	clearedMissionsByMap,
	MVM_MISSIONS,
	SEASON_MAP_LINEUPS,
	unsoldBackground,
	unsoldBackgroundKeys,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

import {
	type ArtSources,
	artCredit,
	artImage,
	artOfSlot,
	artSourceLabel,
	BACKGROUND_ART,
	type BackgroundArt,
	canKeepArt,
	DEFAULT_ART,
	findArt,
	isArtListed,
	type MapClears,
	menuBackdrop,
} from "./lobby-art";

const PUBLIC = join(import.meta.dir, "../../../public");
const NONE: MapClears = new Map();
const NO_SOURCES: ArtSources = new Map();
const MAP_ART = BACKGROUND_ART.filter((art) => art.source === "map");

function poolOf(map: string): BackgroundArt[] {
	return MAP_ART.filter((art) => art.map === map);
}

function missionsOn(map: string): string[] {
	return [...MVM_MISSIONS, ...WORKSHOP_MISSIONS]
		.filter((mission) => mission.mapId === map)
		.map((mission) => mission.popfile);
}

describe("background art", () => {
	test("every key is its slot's, and is used once", () => {
		const keys = BACKGROUND_ART.map((art) => art.key);
		expect(new Set(keys).size).toBe(keys.length);
		for (const art of BACKGROUND_ART) {
			expect(art.key.startsWith(`${art.slot}-`)).toBe(true);
		}
	});

	test("every picture is a file on the site", () => {
		for (const art of BACKGROUND_ART) {
			if (art.image) {
				expect(existsSync(join(PUBLIC, art.image))).toBe(true);
			}
		}
	});

	test("art made from TF2's files is never the kind that could cost money", () => {
		for (const art of BACKGROUND_ART) {
			if (
				art.image === null ||
				art.image.startsWith("/assets/maps/") ||
				art.image.startsWith("/assets/tf2/")
			) {
				expect(art.origin).toBe("tf2");
			} else {
				expect(art.origin).toBe("original");
			}
		}
	});

	test("no generated painting is a background: all of it is TF2's own", () => {
		for (const art of BACKGROUND_ART) {
			expect(art.origin).toBe("tf2");
			expect(art.image?.startsWith("/assets/art/") ?? false).toBe(false);
		}
	});

	test("the picker says where a picture comes from", () => {
		expect(artCredit(findArt("lobby", "lobby-mission-site"))).toBe(
			"TF2 site photo"
		);
		expect(artCredit(findArt("lobby", "lobby-menu-2fort"))).toBe(
			"TF2 main menu"
		);
		expect(artCredit(findArt("lobby", "lobby-mannworks"))).toBe(
			"TF2 site photo"
		);
	});

	test("the lobby follows the mission; the loading screen shows TF2's menu", () => {
		expect(findArt("lobby", null).image).toBeNull();
		const loading = findArt("loading", null);
		expect(loading.menu).toBe(true);
		expect(artImage(loading, "/photo.png")).toBe(menuBackdrop());
	});

	test("the menu is the Smissmas tree over Smissmas, Tough Break otherwise", () => {
		const at = (iso: string) => menuBackdrop(new Date(iso));
		const tree = "/assets/tf2/menu/smissmas-tree.webp";
		const tough = "/assets/tf2/menu/tough-break.webp";
		expect(at("2026-12-11T00:00:00Z")).toBe(tree);
		expect(at("2027-01-07T23:00:00Z")).toBe(tree);
		expect(at("2027-01-08T00:00:00Z")).toBe(tough);
		expect(at("2027-06-01T00:00:00Z")).toBe(tough);
	});

	test("each slot has its standard issue, free, and one that follows the mission", () => {
		for (const slot of ["lobby", "loading"] as const) {
			const standard = findArt(slot, DEFAULT_ART[slot]);
			expect(standard.key).toBe(DEFAULT_ART[slot]);
			expect(canKeepArt(standard, NONE)).toBe(true);
			const follows = artOfSlot(slot).filter(
				(art) => art.image === null && !art.menu
			);
			expect(follows).toHaveLength(1);
			const [follow] = follows;
			expect(follow ? artImage(follow, "/photo.png") : null).toBe("/photo.png");
		}
	});

	test("an unknown or missing key shows the standard issue", () => {
		expect(findArt("lobby", "lobby-retired").key).toBe(DEFAULT_ART.lobby);
		expect(findArt("loading", null).key).toBe(DEFAULT_ART.loading);
		// A key of the other slot is unknown here too.
		expect(findArt("lobby", "loading-menu-mvm").key).toBe(DEFAULT_ART.lobby);
		// A painting retired on 1 Dec 2026 falls back the same way.
		expect(findArt("lobby", "lobby-outpost-dusk").key).toBe(DEFAULT_ART.lobby);
		expect(findArt("loading", "loading-briefing").key).toBe(
			DEFAULT_ART.loading
		);
	});
});

describe("map background pools", () => {
	test("every stock MvM map and Season 1 community map has a pool", () => {
		const maps = new Set(MAP_ART.map((art) => art.map));
		for (const mission of MVM_MISSIONS) {
			expect(maps.has(mission.mapId)).toBe(true);
		}
		for (const map of SEASON_MAP_LINEUPS.flatMap((lineup) => lineup.mapIds)) {
			expect(maps.has(map)).toBe(true);
		}
	});

	test("a pool counts 1, 2, 3 and never needs more missions than its map has", () => {
		for (const map of new Set(MAP_ART.map((art) => art.map ?? ""))) {
			const pool = poolOf(map);
			expect(pool.map((art) => art.step)).toEqual(pool.map((_, i) => i + 1));
			expect(pool.length).toBeLessThanOrEqual(missionsOn(map).length);
		}
	});

	test("each different clear on a map unlocks its next view, until the pool runs out", () => {
		const pool = poolOf("mvm_decoy");
		const decoy = missionsOn("mvm_decoy");
		for (let cleared = 0; cleared <= decoy.length; cleared += 1) {
			const clears = clearedMissionsByMap(decoy.slice(0, cleared));
			const kept = pool.filter((art) => canKeepArt(art, clears)).length;
			expect(kept).toBe(Math.min(cleared, pool.length));
		}
		// The same mission cleared again unlocks nothing more.
		const again = clearedMissionsByMap([decoy[0] ?? "", decoy[0] ?? ""]);
		expect(pool.filter((art) => canKeepArt(art, again))).toHaveLength(1);
	});

	test("clears on one map never unlock another map's views", () => {
		const clears = clearedMissionsByMap(missionsOn("mvm_decoy"));
		for (const art of poolOf("mvm_bigrock")) {
			expect(canKeepArt(art, clears)).toBe(false);
		}
	});

	test("the picker lists the unlocked views and the next one, not the rest", () => {
		const pool = poolOf("mvm_coaltown");
		const clears: MapClears = new Map([["mvm_coaltown", 2]]);
		const listed = pool.filter((art) => isArtListed(art, clears, NO_SOURCES));
		expect(listed.map((art) => art.step)).toEqual([1, 2, 3]);
		expect(
			pool.filter((art) => isArtListed(art, NONE, NO_SOURCES))
		).toHaveLength(1);
		for (const art of BACKGROUND_ART.filter(
			(entry) => entry.source === "free"
		)) {
			expect(isArtListed(art, NONE, NO_SOURCES)).toBe(true);
		}
	});

	test("each view says how many missions it takes", () => {
		const [first, second] = poolOf("mvm_mannworks");
		expect(first?.sourceLabel).toBe("Clear a mission on Mannworks");
		expect(second?.sourceLabel).toBe("Clear 2 missions on Mannworks");
		expect(first?.key).toBe("lobby-mannworks");
		expect(second?.key).toBe("lobby-mannworks-2");
	});

	test("map views are TF2 art, lobby only, and never sold", () => {
		for (const art of MAP_ART) {
			expect(art.origin).toBe("tf2");
			expect(art.slot).toBe("lobby");
		}
	});

	test("clears never unlock catalog art", () => {
		const everything = clearedMissionsByMap(
			[...MVM_MISSIONS, ...WORKSHOP_MISSIONS].map((mission) => mission.popfile)
		);
		for (const art of BACKGROUND_ART) {
			if (art.source === "catalog") {
				expect(canKeepArt(art, everything)).toBe(false);
			}
		}
	});
});

// The audit of 7 Dec 2026 (the R-03 rule on the Backgrounds sheet): no line
// promises art the Catalog does not have.
describe("catalog backgrounds", () => {
	const catalogArt = BACKGROUND_ART.filter((art) => art.source === "catalog");
	const twoFort = findArt("lobby", "lobby-menu-2fort");

	test("are not listed while the Catalog does not list them", () => {
		expect(catalogArt.length).toBeGreaterThan(0);
		for (const art of catalogArt) {
			expect(isArtListed(art, NONE, NO_SOURCES)).toBe(false);
		}
	});

	test("the Catalog sells every one of them for bars, as the same thing", () => {
		const sold = COSMETIC_CATALOG.filter(
			(item) => item.kind === "lobby" || item.kind === "loading"
		);
		expect(sold.map((item) => item.id).sort()).toEqual(
			catalogArt.map((art) => art.key).sort()
		);
		for (const art of catalogArt) {
			const item = sold.find((entry) => entry.id === art.key);
			expect(item?.kind).toBe(art.slot);
			expect(item?.name).toBe(art.name);
			expect(item?.image).toBe(art.image ?? "");
			expect(item?.blurb).toBe(art.line);
			expect(item?.source.kind).toBe("bars");
		}
	});

	test("the Catalog never lists the live 3D map, a map view or a standard one", () => {
		const ids = new Set(COSMETIC_CATALOG.map((item) => item.id));
		for (const art of BACKGROUND_ART) {
			if (art.source !== "catalog") {
				expect(ids.has(art.key)).toBe(false);
			}
		}
	});

	test("a listed one shows with what the Catalog says about it", () => {
		const forBars: ArtSources = new Map([
			[twoFort.key, { bars: 21, kind: "bars" }],
		]);
		expect(isArtListed(twoFort, NONE, forBars)).toBe(true);
		expect(artSourceLabel(twoFort, forBars)).toBe(
			"21 Australium bars, Mann Co. Catalog"
		);
		const earned: ArtSources = new Map([
			[twoFort.key, { how: "Clear Mann Manor", kind: "earned" }],
		]);
		expect(artSourceLabel(twoFort, earned)).toBe("Clear Mann Manor");
	});

	test("one is kept by the merc who bought it, and by no one else", () => {
		expect(canKeepArt(twoFort, NONE)).toBe(false);
		expect(canKeepArt(twoFort, NONE, new Set(["lobby-menu-upward"]))).toBe(
			false
		);
		expect(canKeepArt(twoFort, NONE, new Set([twoFort.key]))).toBe(true);
	});

	test("free and map art keep their own words", () => {
		const standard = findArt("lobby", DEFAULT_ART.lobby);
		expect(artSourceLabel(standard, NO_SOURCES)).toBe("Standard issue");
		const [first] = poolOf("mvm_mannworks");
		expect(first ? artSourceLabel(first, NO_SOURCES) : "").toBe(
			"Clear a mission on Mannworks"
		);
	});
});

// The API equips the backgrounds that are never sold by the game-data list
// (packages/game-data/src/lobby-backgrounds.ts): it has to be this list.
describe("the backgrounds the API knows", () => {
	const unsold = (slot: BackgroundSlot) =>
		artOfSlot(slot).filter(
			(art) => art.source !== "catalog" && art.key !== DEFAULT_ART[slot]
		);

	test("are the site's standard issue and map views, in both slots", () => {
		for (const slot of ["lobby", "loading"] as const) {
			expect(unsoldBackgroundKeys(slot).sort()).toEqual(
				unsold(slot)
					.map((art) => art.key)
					.sort()
			);
		}
	});

	test("take the clears the picker says", () => {
		for (const art of unsold("lobby")) {
			const known = unsoldBackground("lobby", art.key);
			if (art.source === "map") {
				expect(known).toEqual({
					kind: "clears",
					map: art.map ?? "",
					step: art.step ?? 0,
				});
			} else {
				expect(known?.kind).toBe("standard");
			}
		}
	});

	test("have no key for a slot's default: it is the empty slot", () => {
		expect(unsoldBackground("lobby", DEFAULT_ART.lobby)).toBeUndefined();
		expect(unsoldBackground("loading", DEFAULT_ART.loading)).toBeUndefined();
	});
});
