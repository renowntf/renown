import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { findWorkshopMap, WORKSHOP_MAPS } from "@renown/game-data";

import { COVER_PHOTO_SIZES, mapStill } from "./map-photos";
import { MAP_STILLS } from "./map-stills";
import {
	MAP_HERO_IMAGE_URLS,
	mapHeroImage,
	mapThumbnail,
} from "./playlist-data";

const PUBLIC = join(import.meta.dir, "../../public");
/** A 14-bit field of a WebP header. */
const FIELD = 2 ** 14;

/** A WebP file's picture size, from its header (simple, lossless or
 * extended). */
function webpSize(file: Buffer): { height: number; width: number } {
	expect(file.toString("ascii", 0, 4)).toBe("RIFF");
	expect(file.toString("ascii", 8, 12)).toBe("WEBP");
	const chunk = file.toString("ascii", 12, 16);
	if (chunk === "VP8 ") {
		return {
			height: file.readUInt16LE(28) % FIELD,
			width: file.readUInt16LE(26) % FIELD,
		};
	}
	if (chunk === "VP8L") {
		const bits = file.readUInt32LE(21);
		return {
			height: (Math.floor(bits / FIELD) % FIELD) + 1,
			width: (bits % FIELD) + 1,
		};
	}
	expect(chunk).toBe("VP8X");
	return {
		height: file.readUIntLE(27, 3) + 1,
		width: file.readUIntLE(24, 3) + 1,
	};
}

describe("mapHeroImage", () => {
	test("a stock map shows its own scene", () => {
		expect(mapHeroImage("mvm_bigrock")).toBe("/assets/maps/mvm_bigrock.png");
		expect(mapHeroImage("cp_foundry")).toBe(
			"/assets/maps/cp_foundry-scene.jpg"
		);
	});

	test("a Workshop map with a still shows the still, not its thumbnail", () => {
		expect(mapHeroImage("mvm_underworld_rc3")).toBe(
			"/assets/maps/stills/mvm_underworld_rc3.webp"
		);
	});

	test("no map, or a map the site does not know, shows Mannworks", () => {
		expect(mapHeroImage(undefined)).toBe("/assets/maps/mvm_mannworks.png");
		expect(mapHeroImage("mvm_not_a_map")).toBe(
			"/assets/maps/mvm_mannworks.png"
		);
	});

	test("every map the lobby can show has a full-size photo", () => {
		for (const map of WORKSHOP_MAPS) {
			expect(mapHeroImage(map.id)).toBe(`/assets/maps/stills/${map.id}.webp`);
		}
		for (const [mapId, photo] of Object.entries(MAP_HERO_IMAGE_URLS)) {
			expect(mapHeroImage(mapId)).toBe(photo);
		}
	});
});

describe("mapStill", () => {
	test("only a map in the stills list has a still", () => {
		expect(mapStill("mvm_underworld_rc3")).toBe(
			"/assets/maps/stills/mvm_underworld_rc3.webp"
		);
		expect(mapStill("mvm_bigrock")).toBeUndefined();
		expect(mapStill("toString")).toBeUndefined();
		expect(mapStill(undefined)).toBeUndefined();
	});
});

describe("mapThumbnail", () => {
	test("a small picture takes the Workshop thumbnail before the still", () => {
		const image = findWorkshopMap("mvm_underworld_rc3")?.image;
		expect(image).toBeTruthy();
		expect(mapThumbnail("mvm_underworld_rc3")).toBe(image ?? "");
	});

	test("a stock map and no map keep their pictures", () => {
		expect(mapThumbnail("mvm_bigrock")).toBe("/assets/maps/mvm_bigrock.png");
		expect(mapThumbnail(undefined)).toBe("/assets/maps/mvm_mannworks.png");
	});
});

describe("the stills on disk", () => {
	test("each listed still exists at its listed size", () => {
		for (const [mapId, size] of Object.entries(MAP_STILLS)) {
			const file = readFileSync(
				join(PUBLIC, "assets/maps/stills", `${mapId}.webp`)
			);
			expect({ mapId, ...webpSize(file) }).toEqual({ mapId, ...size });
		}
	});

	test("each still is screen-shaped and wide enough for a laptop", () => {
		for (const [mapId, size] of Object.entries(MAP_STILLS)) {
			const aspect = size.width / size.height;
			expect({ mapId, wide: size.width >= 1280 }).toEqual({
				mapId,
				wide: true,
			});
			expect({ mapId, shaped: aspect >= 1.55 && aspect <= 2.4 }).toEqual({
				mapId,
				shaped: true,
			});
		}
	});
});

describe("COVER_PHOTO_SIZES", () => {
	test("an upright window loads the photo at its drawn width", () => {
		// A 16:9 photo covering a 390x844 window is 844 * 16 / 9 = 1500 px wide.
		expect(COVER_PHOTO_SIZES).toBe("(max-aspect-ratio: 16/9) 178vh, 100vw");
	});
});
