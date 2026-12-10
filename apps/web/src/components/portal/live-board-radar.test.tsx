import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LiveMatch, LiveMatchPlayer, LiveRadar } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as RadarModule from "./live-board-radar";
import { RADAR_MAPS } from "./live-radar-maps.generated";

// The live board's radar: the baked map from above with a numbered marker
// per merc, matched to the squad by the game's user ID.

let radarMarkers: typeof RadarModule.radarMarkers;
let RadarBoard: typeof RadarModule.RadarBoard;

const PUBLIC = join(import.meta.dir, "../../../public");
const CSS = readFileSync(
	join(import.meta.dir, "../../styles/live/radar.css"),
	"utf8"
);

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ radarMarkers, RadarBoard } = await import("./live-board-radar"));
}, 30_000);

function player(id: string, name: string, isYou = false): LiveMatchPlayer {
	return {
		alive: true,
		avatarUrl: null,
		classId: "soldier",
		credits: 0,
		damage: 0,
		displayName: name,
		healing: 0,
		id,
		isYou,
		ping: null,
		seasonLevel: null,
		support: 0,
		tankDamage: 0,
	};
}

const MAP = RADAR_MAPS.mvm_coaltown;
const PLAYERS = [player("3", "Ana"), player("5", "Bo", true)];

function radarOf(mapId: string): LiveRadar {
	if (!MAP) {
		throw new Error("mvm_coaltown has no radar");
	}
	return {
		at: "2026-12-11T10:00:00.000Z",
		mapId,
		players: [
			// A bot: on the radar, not on the squad.
			{ alive: true, classId: "heavy", id: "9", x: MAP.x0, y: MAP.y0, yaw: 0 },
			{
				alive: false,
				classId: "medic",
				id: "5",
				x: MAP.x0 + (MAP.width * MAP.cell) / 2,
				y: MAP.y0 - (MAP.height * MAP.cell) / 4,
				yaw: 45,
			},
			{
				alive: true,
				classId: null,
				id: "3",
				x: MAP.x0 - 9999,
				y: MAP.y0 + 9999,
				yaw: 180,
			},
		],
	};
}

function matchOn(mapId: string): LiveMatch {
	return {
		mapId,
		players: PLAYERS,
		serverId: "ab12",
	} as unknown as LiveMatch;
}

describe("radar markers", () => {
	test("follow the squad order, then the mercs not on it", () => {
		const markers = radarMarkers(
			radarOf("mvm_coaltown"),
			MAP ?? never(),
			PLAYERS
		);
		expect(markers.map((marker) => [marker.number, marker.id])).toEqual([
			[1, "3"],
			[2, "5"],
			[3, "9"],
		]);
		expect(markers.map((marker) => marker.label)).toEqual([
			"Ana",
			"Bo",
			"Heavy",
		]);
		expect(markers[1]?.isYou).toBe(true);
		expect(markers[1]?.alive).toBe(false);
		// The squad's class stands in while the game has none.
		expect(markers[0]?.classId).toBe("soldier");
	});

	test("sit where the map picture shows the spot", () => {
		const [ana, bo, bot] = radarMarkers(
			radarOf("mvm_coaltown"),
			MAP ?? never(),
			PLAYERS
		);
		expect([bo?.left, bo?.top]).toEqual([50, 25]);
		expect([bot?.left, bot?.top]).toEqual([0, 0]);
		// Off the picture: kept on its edge.
		expect([ana?.left, ana?.top]).toEqual([0, 0]);
	});
});

function never(): never {
	throw new Error("missing");
}

describe("radar board", () => {
	test("shows nothing on a map without a drawing", () => {
		expect(
			renderToStaticMarkup(
				<RadarBoard match={matchOn("mvm_nowhere")} radar={null} />
			)
		).toBe("");
	});

	test("waits for positions, and ignores a report from another map", () => {
		const html = renderToStaticMarkup(
			<RadarBoard
				match={matchOn("mvm_coaltown")}
				radar={radarOf("mvm_bigrock")}
			/>
		);
		expect(html).toContain("/assets/maps/radar/mvm_coaltown.png");
		expect(html).toContain("Waiting for positions from the server");
		expect(html).not.toContain("lv-dot");
	});

	test("numbers each merc on the map and in the key", () => {
		const html = renderToStaticMarkup(
			<RadarBoard
				match={matchOn("mvm_coaltown")}
				radar={radarOf("mvm_coaltown")}
			/>
		);
		expect(html).not.toContain("Waiting for positions");
		expect(html).toContain("2 of 3 up");
		expect(html.match(/class="lv-dot /g)?.length).toBe(3);
		expect(html).toContain('title="Bo"');
		expect(html).toContain("You");
		expect(html).toContain("Down");
	});
});

describe("radar pictures", () => {
	test("every map with a radar has its picture at the size listed", () => {
		for (const [mapId, map] of Object.entries(RADAR_MAPS)) {
			expect(findMapById(mapId)?.id).toBe(mapId);
			const png = readFileSync(join(PUBLIC, `assets/maps/radar/${mapId}.png`));
			expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
				map.width,
				map.height,
			]);
		}
	});

	test("markers glide only for players who allow motion", () => {
		const motion = CSS.indexOf("prefers-reduced-motion: no-preference");
		expect(motion).toBeGreaterThan(0);
		expect(CSS.indexOf("transition")).toBeGreaterThan(motion);
	});
});
