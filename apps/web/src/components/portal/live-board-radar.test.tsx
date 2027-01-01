import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LiveMatch, LiveMatchPlayer, LiveRadar } from "@renown/game-data";
import { AOT_POOL_MAPS, findMapById } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as RadarModule from "./live-board-radar";
import { OVERVIEW_MAPS } from "./live-overview-maps.generated";
import type * as CardModule from "./live-radar-card";
import { RADAR_MAPS } from "./live-radar-maps.generated";
import type * as MarkersModule from "./live-radar-markers";

// The live board's radar: the baked map from above with a marker per merc,
// matched to the squad by the game's user ID. A person wears their Steam
// picture and their class, a bot only its class, and a click on any marker
// opens a card with its health and numbers.

let radarMarkers: typeof MarkersModule.radarMarkers;
let radarExtras: typeof MarkersModule.radarExtras;
let findRadarPick: typeof MarkersModule.findRadarPick;
let robotLook: typeof MarkersModule.robotLook;
let healthGrade: typeof MarkersModule.healthGrade;
let RadarBoard: typeof RadarModule.RadarBoard;
let RadarCard: typeof CardModule.RadarCard;
let spreadMarkers: typeof MarkersModule.spreadMarkers;

const PUBLIC = join(import.meta.dir, "../../../public");
const CSS = readFileSync(
	join(import.meta.dir, "../../styles/live/radar.css"),
	"utf8"
);

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ RadarBoard } = await import("./live-board-radar"));
	({ RadarCard } = await import("./live-radar-card"));
	({
		findRadarPick,
		healthGrade,
		radarExtras,
		radarMarkers,
		robotLook,
		spreadMarkers,
	} = await import("./live-radar-markers"));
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
		expect(markers.map((marker) => marker.id)).toEqual(["3", "5", "9"]);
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

	test("draws each merc on the map and in the key", () => {
		const html = renderToStaticMarkup(
			<RadarBoard
				match={matchOn("mvm_coaltown")}
				radar={radarOf("mvm_coaltown")}
			/>
		);
		expect(html).not.toContain("Waiting for positions");
		expect(html).toContain("2 of 3 up");
		expect(html.match(/class="lv-pin /g)?.length).toBe(3);
		// Each marker is a button, and so is its row in the key.
		expect(html.match(/<button[^>]*data-testid="radar-merc"/g)?.length).toBe(3);
		expect(html.match(/<button[^>]*data-testid="radar-key-row"/g)?.length).toBe(
			3
		);
		expect(html).toContain('title="Bo"');
		// Nothing is picked until a click: no card.
		expect(html).not.toContain('data-testid="radar-card"');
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

	test("every map an Expedition can go to has its pictures (#913)", () => {
		// Drawn by .github/workflows/map-pictures.yml. Without them the live
		// page of a match there shows no map at all.
		const bare = AOT_POOL_MAPS.map(({ mapId }) => mapId).filter(
			(mapId) => !(RADAR_MAPS[mapId] && OVERVIEW_MAPS[mapId])
		);
		expect(bare).toEqual([]);
	});

	test("every overview covers its radar's patch, so markers land alike", () => {
		for (const [mapId, overview] of Object.entries(OVERVIEW_MAPS)) {
			const map = RADAR_MAPS[mapId];
			expect(map).toBeDefined();
			if (!map) {
				continue;
			}
			// The same shape, to a pixel of rounding: both pictures at the size
			// of the longer side, as the short side is the one that is rounded.
			const scale =
				Math.max(overview.height, overview.width) /
				Math.max(map.height, map.width);
			const width = Math.abs(overview.width - map.width * scale);
			expect(width).toBeLessThanOrEqual(1);
			const height = Math.abs(overview.height - map.height * scale);
			expect(height).toBeLessThanOrEqual(1);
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
		expect(big).toContain("--lv-radar-tall: calc(100svh - 60px);");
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

	test("mercs on one spot fan out so every face shows", () => {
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
			// Markers are 34 pixels across: their centres sit farther apart.
			expect(Math.hypot(one.dx - two.dx, one.dy - two.dy)).toBeGreaterThan(34);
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

describe("who a marker is", () => {
	const STEAM = "https://avatars.steamstatic.com/example_medium.jpg";

	function faces(): LiveRadar {
		return {
			at: "2026-12-14T10:00:00.000Z",
			mapId: "mvm_coaltown",
			players: [
				{
					alive: true,
					classId: "medic",
					health: 98,
					id: "3",
					maxHealth: 150,
					team: "red",
					x: 0,
					y: 0,
					yaw: 0,
				},
				{
					alive: true,
					bot: true,
					classId: "sniper",
					health: 125,
					id: "9",
					maxHealth: 125,
					team: "red",
					x: 0,
					y: 0,
					yaw: 0,
				},
				{
					alive: true,
					classId: "spy",
					id: "12",
					team: "blu",
					x: 0,
					y: 0,
					yaw: 0,
				},
			],
			robots: [
				{
					classId: "heavy",
					giant: true,
					health: 3180,
					icon: "heavy_gru",
					id: "40",
					maxHealth: 5000,
					x: 0,
					y: 0,
					yaw: 90,
				},
			],
			tanks: [{ health: 0.62, id: "77", x: 0, y: 0 }],
		};
	}

	const squad = [
		{ ...player("3", "Ana"), avatarUrl: STEAM, classId: "medic" as const },
		// A bot never wears a picture, whatever the squad row says.
		{ ...player("9", "Sniper Bot"), avatarUrl: STEAM },
	];

	test("a person wears their Steam picture, a bot only its class", () => {
		const [ana, bot, spy] = radarMarkers(faces(), MAP ?? never(), squad);
		expect([ana?.avatarUrl, ana?.bot, ana?.team]).toEqual([
			STEAM,
			false,
			"red",
		]);
		expect([bot?.avatarUrl, bot?.bot]).toEqual([null, true]);
		expect([spy?.avatarUrl, spy?.team, spy?.health]).toEqual([
			null,
			"blu",
			null,
		]);
		expect(ana?.health).toEqual({ max: 150, now: 98 });
		const html = renderToStaticMarkup(
			<RadarBoard
				match={{ ...matchOn("mvm_coaltown"), players: squad }}
				radar={faces()}
			/>
		);
		// On the map and in the key: the picture with the class on its corner.
		expect(html.match(/class="lv-face has-avatar is-red/g)?.length).toBe(2);
		expect(html.match(/class="lv-face__class"/g)?.length).toBe(2);
		expect(html).toContain('class="lv-pin is-blu');
		expect(html).toContain('aria-label="Ana, 98 of 150 health"');
		expect(html).toContain('aria-label="Giant Heavy, 3180 of 5000 health"');
		// A robot shows which way it faces, as a merc does.
		expect(html.match(/class="lv-bot__aim"/g)?.length).toBe(1);
		expect(html).toMatch(/data-testid="radar-robot"[^>]*--lv-yaw:-90deg/);
	});

	test("a card says what the game server said, and no more", () => {
		const map = MAP ?? never();
		const markers = radarMarkers(faces(), map, squad);
		const extras = radarExtras(faces(), map);
		const card = (kind: "merc" | "robot" | "tank", id: string, look = "") => {
			const pick = findRadarPick({ id, kind, look }, markers, extras, null);
			return pick
				? renderToStaticMarkup(
						<RadarCard onClose={() => undefined} pick={pick} top={false} />
					)
				: null;
		};
		const ana = card("merc", "3") ?? "";
		expect(ana).toContain("Ana");
		expect(ana).toContain("Medic");
		expect(ana).toContain("98<small> / 150</small>");
		expect(ana).toContain("Damage");
		// No health from the server: no health line, never a made-up one.
		const spy = card("merc", "12") ?? "";
		expect(spy).toContain("BLU");
		expect(spy).not.toContain("radar-card-health");
		expect(spy).not.toContain("Damage");
		expect(card("merc", "9")).toContain(">Bot</em>");
		const giant = extras.robots[0] ?? never();
		expect(card("robot", "40", robotLook(giant))).toContain("3,180");
		// The next robot to take the game ID is not the one that was picked.
		expect(card("robot", "40", "scout:scout:0")).toBeNull();
		expect(card("tank", "77")).toContain("62%");
		expect(card("merc", "404")).toBeNull();
	});

	test("a health bar turns gold under half and red under a quarter", () => {
		expect([healthGrade(1), healthGrade(0.5), healthGrade(0.49)]).toEqual([
			"fine",
			"fine",
			"hurt",
		]);
		expect([healthGrade(0.25), healthGrade(0.24)]).toEqual(["hurt", "low"]);
	});
});
