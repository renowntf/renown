import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { AOT_POOL_MAPS } from "@renown/game-data";

import { MAP_HERO_IMAGE_URLS, mapHeroImage, mapThumbnail } from "./map-photos";
import { POOL_PHOTOS } from "./pool-photos";

// The photos themselves are Valve's and not in git, so these tests read only
// the lists: they also run where the files are missing.
const TOOLS = join(import.meta.dir, "../../../../tools");
const HASH_AND_GAP = 66;
const FOLDER = "apps/web/public/assets/maps/pool/";

const lines = (file: string) =>
	readFileSync(join(TOOLS, file), "utf8")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("#"));
const manifest = new Set(
	lines("tf-assets/manifest.txt").map((line) => line.slice(HASH_AND_GAP))
);

describe("the photos of the Attack on Teufort maps", () => {
	test("every map in the pool shows its own photo, and the site has it", () => {
		expect(AOT_POOL_MAPS.length).toBeGreaterThan(0);
		const fallback = mapHeroImage(undefined);
		const missing = AOT_POOL_MAPS.filter(({ mapId }) => {
			const photo = mapHeroImage(mapId);
			return (
				(photo === fallback && MAP_HERO_IMAGE_URLS[mapId] !== photo) ||
				!manifest.has(`apps/web/public${photo}`)
			);
		});
		expect(missing.map(({ mapId }) => mapId)).toEqual([]);
	});

	test("a small picture of the map is the same photo", () => {
		expect(mapHeroImage("ctf_turbine")).toBe(
			"/assets/maps/pool/ctf_turbine.webp"
		);
		expect(mapThumbnail("ctf_turbine")).toBe(
			"/assets/maps/pool/ctf_turbine.webp"
		);
	});

	test("the list, the tool's crops and the manifest name the same maps", () => {
		const listed = [...POOL_PHOTOS].sort();
		const cut = lines("pool-photos.txt").map((line) => line.split(" ")[0]);
		const stored = [...manifest]
			.filter((path) => path.startsWith(FOLDER))
			.map((path) => path.slice(FOLDER.length, -".webp".length));
		expect(cut.sort()).toEqual(listed);
		expect(stored.sort()).toEqual(listed);
	});

	test("a map with a sharper picture of its own is not in the list", () => {
		expect(
			[...POOL_PHOTOS].filter((mapId) =>
				Object.hasOwn(MAP_HERO_IMAGE_URLS, mapId)
			)
		).toEqual([]);
	});
});
