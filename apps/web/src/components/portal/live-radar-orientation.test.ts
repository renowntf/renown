import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { inflateSync } from "node:zlib";

import { RADAR_MAPS } from "./live-radar-maps.generated";
import { placeOnMap } from "./live-radar-objective";

// The live radar's picture and its markers must turn the same way on every
// map (#107). The defender bots' sniper spots are real places on each map, in
// the same units the game server sends, so they must land on the picture's
// floor. A picture that was turned or mirrored puts some of them in the dark
// around it.

const ROOT = join(import.meta.dir, "../../../../..");
const SPOTS = join(ROOT, "game/tf/addons/sourcemod/configs/defenderbots/map");
const PICTURES = join(ROOT, "apps/web/public/assets/maps/radar");
const ORIGIN = /"origin"\s+"(-?[\d.]+) (-?[\d.]+) /g;

/** Maps shaped so that every wrong turn leaves a spot off the floor. */
const TELLING = [
	"mvm_badwater_final",
	"mvm_giza_b7",
	"mvm_isolation_rc3",
	"mvm_metro_rc4",
	"mvm_rottenburg",
];

interface Spot {
	x: number;
	y: number;
}

/** Each way the picture could be turned wrong, from 0 to 1 on both sides. */
const WRONG_TURNS: readonly ((left: number, top: number) => number[])[] = [
	(left, top) => [1 - left, top],
	(left, top) => [left, 1 - top],
	(left, top) => [1 - left, 1 - top],
	(left, top) => [top, left],
];

/** Whether a spot of a radar picture is floor: its opaque part. The pictures
 * are indexed PNGs with unfiltered rows (scripts/map-radar/png.ts). */
function floorOf(mapId: string): (left: number, top: number) => boolean {
	const png = readFileSync(join(PICTURES, `${mapId}.png`));
	const width = png.readUInt32BE(16);
	const height = png.readUInt32BE(20);
	const data: Uint8Array[] = [];
	let alpha: Uint8Array = new Uint8Array();
	let at = 8;
	while (at < png.length) {
		const size = png.readUInt32BE(at);
		const kind = png.toString("latin1", at + 4, at + 8);
		const body = png.subarray(at + 8, at + 8 + size);
		if (kind === "tRNS") {
			alpha = body;
		} else if (kind === "IDAT") {
			data.push(body);
		}
		at += 12 + size;
	}
	const rows = inflateSync(Buffer.concat(data));
	return (left, top) => {
		const x = Math.min(width - 1, Math.floor(left * width));
		const y = Math.min(height - 1, Math.floor(top * height));
		const colour = rows[y * (width + 1) + 1 + x] ?? 0;
		return (alpha[colour] ?? 255) > 200;
	};
}

/** Each map's real spots; a Workshop map's file also has its file ID. */
function realSpots(): Map<string, Spot[]> {
	const spots = new Map<string, Spot[]>();
	for (const folder of [SPOTS, join(SPOTS, "workshop")]) {
		for (const name of readdirSync(folder)) {
			const mapId = basename(name, ".cfg").split(".")[0] ?? "";
			if (name.endsWith(".cfg") && RADAR_MAPS[mapId]) {
				const text = readFileSync(join(folder, name), "utf8");
				spots.set(
					mapId,
					[...text.matchAll(ORIGIN)].map((origin) => ({
						x: Number(origin[1]),
						y: Number(origin[2]),
					}))
				);
			}
		}
	}
	return spots;
}

/** How many of a map's spots land on the floor: with the picture as it is
 * drawn, and with each wrong turn. */
function landed(
	mapId: string,
	spots: readonly Spot[]
): { drawn: number; wrong: number[] } {
	const map = RADAR_MAPS[mapId];
	if (!map) {
		throw new Error(`${mapId} has no radar`);
	}
	const isFloor = floorOf(mapId);
	const placed = spots.map(({ x, y }) => {
		const { left, top } = placeOnMap(map, x, y);
		return { left: left / 100, top: top / 100 };
	});
	return {
		drawn: placed.filter(({ left, top }) => isFloor(left, top)).length,
		wrong: WRONG_TURNS.map(
			(turn) =>
				placed.filter((spot) => {
					const [left = 0, top = 0] = turn(spot.left, spot.top);
					return isFloor(left, top);
				}).length
		),
	};
}

describe("the live radar's picture and its markers", () => {
	const spots = realSpots();

	test("turn the same way: only as drawn do all real spots have floor", () => {
		for (const mapId of TELLING) {
			const real = spots.get(mapId) ?? [];
			expect(real.length).toBeGreaterThanOrEqual(5);
			const { drawn, wrong } = landed(mapId, real);
			expect(`${mapId} ${drawn}`).toBe(`${mapId} ${real.length}`);
			expect(Math.max(...wrong)).toBeLessThan(real.length);
		}
	});

	test("line up on every map with a drawing and known spots", () => {
		let all = 0;
		let floor = 0;
		for (const [mapId, real] of spots) {
			all += real.length;
			floor += landed(mapId, real).drawn;
		}
		expect(spots.size).toBeGreaterThanOrEqual(20);
		// A few spots stand on a roof or ledge the drawing leaves out.
		expect(floor / all).toBeGreaterThan(0.9);
	});
});
