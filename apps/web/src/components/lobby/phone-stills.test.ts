// Every 3D lobby map has a phone still (phone-stills.ts), drawn from a spot
// the map has, and listed in the TF2 files manifest so the site ships it.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lobbySpotsOf } from "./lobby-spots";
import { MAP_SCENES } from "./map-backdrop";
import { PHONE_STILL_SPOTS, phoneStill } from "./phone-stills";

const manifest = readFileSync(
	join(import.meta.dir, "../../../../../tools/tf-assets/manifest.txt"),
	"utf8"
);

describe("phone stills", () => {
	test("every 3D lobby map has one, and only those", () => {
		expect(Object.keys(PHONE_STILL_SPOTS).sort()).toEqual(
			[...MAP_SCENES].sort()
		);
	});

	test("each is drawn from one of its map's spots", () => {
		for (const [map, spot] of Object.entries(PHONE_STILL_SPOTS)) {
			expect({ map, spot: spot < lobbySpotsOf(map).length }).toEqual({
				map,
				spot: true,
			});
		}
	});

	test("each picture ships in the TF2 files", () => {
		for (const map of MAP_SCENES) {
			const path = `apps/web/public${phoneStill(map)}`;
			expect({ listed: manifest.includes(`  ${path}\n`), path }).toEqual({
				listed: true,
				path,
			});
		}
	});

	test("a map with no 3D scene has none", () => {
		expect(phoneStill(null)).toBeNull();
		expect(phoneStill("ctf_2fort")).toBeNull();
	});
});
