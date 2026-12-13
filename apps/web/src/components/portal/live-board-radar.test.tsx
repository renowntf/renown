import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LiveMatch, LiveMatchPlayer, LiveRadar } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as RadarModule from "./live-board-radar";
import { OVERVIEW_MAPS } from "./live-overview-maps.generated";
import { RADAR_MAPS } from "./live-radar-maps.generated";

// The live board's radar: the baked map from above with a numbered marker
// per merc, matched to the squad by the game's user ID.

let radarMarkers: typeof RadarModule.radarMarkers;
let RadarBoard: typeof RadarModule.RadarBoard;
let spreadMarkers: typeof RadarModule.spreadMarkers;

const PUBLIC = join(import.meta.dir, "../../../public");
const CSS = readFileSync(
	join(import.meta.dir, "../../styles/live/radar.css"),
	"utf8"
);

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ radarMarkers, RadarBoard, spreadMarkers } = await import(
		"./live-board-radar"
	));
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
		expect(html).toContain("overview%2Fmvm_coaltown.webp");
		expect(html).toContain("Waiting for positions from the server");
		expect(html).not.toContain("lv-pin");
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
		expect(html.match(/class="lv-pin /g)?.length).toBe(3);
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

	test("every overview covers its radar's patch, so markers land alike", () => {
		for (const [mapId, overview] of Object.entries(OVERVIEW_MAPS)) {
			const map = RADAR_MAPS[mapId];
			expect(map).toBeDefined();
			if (!map) {
				continue;
			}
			// The same shape, to a pixel of rounding.
			const width = (overview.height * map.width) / map.height;
			expect(Math.abs(overview.width - width)).toBeLessThanOrEqual(1);
			const webp = readFileSync(
				join(PUBLIC, `assets/maps/overview/${mapId}.webp`)
			);
			expect(webp.toString("latin1", 8, 12)).toBe("WEBP");
		}
	});

	test("shows the textured overview when the map has one", () => {
		const mapId = Object.keys(OVERVIEW_MAPS)[0] as string;
		const html = renderToStaticMarkup(
			<RadarBoard match={matchOn(mapId)} radar={radarOf(mapId)} />
		);
		expect(html).toContain(`overview%2F${mapId}.webp`);
		expect(html).not.toContain(`radar%2F${mapId}.png`);
	});

	test("a Big map button lays the radar over the whole window", () => {
		const html = renderToStaticMarkup(
			<RadarBoard match={matchOn("mvm_coaltown")} radar={null} />
		);
		expect(html).toContain('data-testid="live-radar-grow"');
		expect(html).toContain('aria-pressed="false"');
		expect(html).toContain("Big map");
		const big = readFileSync(
			join(import.meta.dir, "../../styles/live/radar-big.css"),
			"utf8"
		);
		const open = big.slice(big.indexOf(".lv-radar.is-big .lv-radar__body {"));
		expect(open).toContain("position: fixed;");
		expect(open).toContain("inset: 0;");
		// Taller than the page's map, which is capped at 780px or the window.
		expect(big).toContain("--lv-radar-tall: calc(100svh - 40px);");
		expect(CSS).toContain("--lv-radar-tall: max(780px, calc(100svh - 200px));");
	});

	test("markers glide only for players who allow motion", () => {
		const motion = CSS.indexOf("prefers-reduced-motion: no-preference");
		expect(motion).toBeGreaterThan(0);
		expect(CSS.indexOf("transition")).toBeGreaterThan(motion);
	});
});

describe("crowded markers", () => {
	const map = { height: 1000, width: 500 };

	test("a merc on their own stays on their spot", () => {
		expect(
			spreadMarkers(
				[
					{ left: 10, top: 10 },
					{ left: 80, top: 80 },
				],
				map
			).map((pin) => [pin.dx, pin.dy])
		).toEqual([
			[0, 0],
			[0, 0],
		]);
	});

	test("mercs on one spot fan out so every number shows", () => {
		const pins = spreadMarkers(
			[
				{ left: 40, top: 40 },
				{ left: 41, top: 40.5 },
				{ left: 40, top: 41 },
				{ left: 90, top: 90 },
			],
			map
		);
		const ring = pins.slice(0, 3).map((pin) => `${pin.dx},${pin.dy}`);
		expect(new Set(ring).size).toBe(3);
		for (const [a, b] of [
			[0, 1],
			[1, 2],
			[0, 2],
		] as const) {
			const one = pins[a] ?? never();
			const two = pins[b] ?? never();
			// Markers are 28 pixels across: their centres sit farther apart.
			expect(Math.hypot(one.dx - two.dx, one.dy - two.dy)).toBeGreaterThan(28);
		}
		expect([pins[3]?.dx, pins[3]?.dy]).toEqual([0, 0]);
		// The spot itself is kept; only the drawing moves.
		expect([pins[1]?.left, pins[1]?.top]).toEqual([41, 40.5]);
	});

	test("names print without the game's colour tags", () => {
		const [ana] = radarMarkers(
			{
				at: "2026-12-12T14:00:00.000Z",
				mapId: "mvm_coaltown",
				players: [
					{ alive: true, classId: "medic", id: "3", x: 0, y: 0, yaw: 0 },
				],
			},
			MAP ?? never(),
			[{ ...player("3", "<#EF8141>Poot {red}Man"), classId: "medic" }]
		);
		expect(ana?.label).toBe("Poot Man");
	});
});
