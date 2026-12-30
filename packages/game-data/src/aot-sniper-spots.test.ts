import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { AOT_POOL_MAPS } from "./aot-map-pool";

// The Defender Bots read each map's sniper spots from a file and log an error
// at every round start without one (issue #267).

const SPOTS = join(
	import.meta.dir,
	"../../../game/tf/addons/sourcemod/configs/defenderbots/map"
);
const LAYOUT =
	/^"MapConfig"\s*\{\s*"SniperSpot"\s*\{(?:\s*"\d+"\s*\{\s*"origin"\s+"-?[\d.]+ -?[\d.]+ -?[\d.]+"\s*\})+\s*\}\s*\}\s*$/;

/** Their nav meshes do not say what each area sees, so tools/sniper_spots.py
 * cannot tell a real spot from a made-up one. */
const NO_SIGHT_DATA = ["ctf_pressure", "pd_farmageddon"];

describe("the Defender Bots' sniper spots on the Attack on Teufort maps", () => {
	test("every map in the pool has its own file, but for the known two", () => {
		const missing = AOT_POOL_MAPS.map(({ mapId }) => mapId).filter(
			(mapId) => !existsSync(join(SPOTS, `${mapId}.cfg`))
		);
		expect(missing.sort()).toEqual(NO_SIGHT_DATA);
	});

	test("each file has the layout the plugin reads, with at least one spot", () => {
		const broken = AOT_POOL_MAPS.map(({ mapId }) => `${mapId}.cfg`)
			.filter((name) => readdirSync(SPOTS).includes(name))
			.filter((name) => !LAYOUT.test(readFileSync(join(SPOTS, name), "utf8")));
		expect(broken).toEqual([]);
	});
});
