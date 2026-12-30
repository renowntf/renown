import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	type LiveMatch,
	type LiveRadar,
	MVM_MISSIONS,
	robotById,
	robotHeadStill,
	robotHeadStillUrl,
	type WatchListAnswer,
	type WatchListMatch,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { WatchSeedProvider } from "../watch-seed";
import type * as RadarModule from "./live-board-radar";
import type * as CardModule from "./live-radar-card";
import { RADAR_MAPS } from "./live-radar-maps.generated";
import type * as MarkersModule from "./live-radar-markers";
import type * as ScreenModule from "./live-screen";
import type * as ListModule from "./live-watch-list";
import { locationState } from "./portal-routes";

// The public live page: the robots, Tanks, bomb and hatch on the radar,
// real-time watch mode, the watch page's address, and the list's words.

let radarExtras: typeof MarkersModule.radarExtras;
let RadarBoard: typeof RadarModule.RadarBoard;
let RadarCard: typeof CardModule.RadarCard;
let watchedServerId: typeof ScreenModule.watchedServerId;
let watchProgress: typeof ListModule.watchProgress;
let WatchList: typeof ListModule.WatchList;

const CSS = readFileSync(
	join(import.meta.dir, "../../styles/live/radar-mvm.css"),
	"utf8"
);
const WATCH_CSS = readFileSync(
	join(import.meta.dir, "../../styles/live/watch.css"),
	"utf8"
);

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ RadarBoard } = await import("./live-board-radar"));
	({ RadarCard } = await import("./live-radar-card"));
	({ radarExtras } = await import("./live-radar-markers"));
	({ watchedServerId } = await import("./live-screen"));
	({ WatchList, watchProgress } = await import("./live-watch-list"));
}, 30_000);

const MAP = RADAR_MAPS.mvm_coaltown;
const TIMER = /role="timer">([^<]*)</;
const TANK_BUTTON = /<button[^>]*data-testid="radar-tank"/;

function map() {
	if (!MAP) {
		throw new Error("mvm_coaltown has no radar");
	}
	return MAP;
}

/** A spot by its share of the picture, from the left and the top. */
function at(left: number, top: number) {
	const m = map();
	return {
		x: m.x0 + m.width * m.cell * left,
		y: m.y0 - m.height * m.cell * top,
	};
}

function mvmRadar(carrierId: string | null): LiveRadar {
	return {
		at: "2026-12-12T14:00:00.000Z",
		bomb: { carrierId, ...at(0.5, 0.5) },
		hatch: at(0.1, 0.9),
		mapId: "mvm_coaltown",
		players: [
			{ alive: true, classId: "soldier", id: "3", ...at(0.2, 0.2), yaw: 0 },
		],
		robots: [
			{
				classId: "heavy",
				giant: true,
				icon: "heavy_gru",
				id: "40",
				...at(0.5, 0.5),
				yaw: 90,
			},
			// An older game server names no icon.
			{ classId: "scout", giant: false, id: "41", ...at(0.6, 0.4), yaw: 0 },
		],
		tanks: [{ health: 1.4, id: "77", ...at(0.75, 0.25) }],
		wave: 3,
	};
}

function matchOn(mapId: string): LiveMatch {
	return {
		mapId,
		players: [],
		serverId: "ab12",
	} as unknown as LiveMatch;
}

describe("the robots, Tanks, bomb and hatch", () => {
	test("a giant carrying the bomb wears it, and the bomb is not drawn twice", () => {
		const extras = radarExtras(mvmRadar("40"), map());
		expect(
			extras.robots.map((robot) => [robot.id, robot.giant, robot.bomb])
		).toEqual([
			["40", true, true],
			["41", false, false],
		]);
		expect(extras.robots[0]?.label).toBe("Giant Heavy, carrying the bomb");
		expect(extras.bombCarried).toBe(true);
		expect(extras.bomb).toBeNull();
		expect([extras.robots[1]?.left, extras.robots[1]?.top]).toEqual([60, 40]);
	});

	test("a dropped bomb lies where it fell; a Tank's health stays 0 to 1", () => {
		const extras = radarExtras(mvmRadar(null), map());
		expect(extras.bombCarried).toBe(false);
		expect(extras.bomb).toEqual({ left: 50, top: 50 });
		expect(extras.tanks).toEqual([{ health: 1, id: "77", left: 75, top: 25 }]);
		expect(extras.hatch).toEqual({ left: 10, top: 90 });
	});

	test("a merc carrying the bomb wears it", () => {
		const extras = radarExtras(mvmRadar("3"), map());
		expect(extras.bombCarried).toBe(true);
		expect(extras.bomb).toBeNull();
		expect(extras.robots.some((robot) => robot.bomb)).toBe(false);
	});

	test("a radar with no Mann vs. Machine parts draws none", () => {
		const extras = radarExtras(
			{
				...mvmRadar(null),
				bomb: undefined,
				hatch: undefined,
				robots: undefined,
				tanks: undefined,
			},
			map()
		);
		expect(extras).toEqual({
			bomb: null,
			bombCarried: false,
			hatch: null,
			objective: {
				cart: null,
				goals: [],
				objective: null,
				points: [],
				track: null,
				words: { carried: "Bomb", drop: "Hatch", point: "Control point" },
			},
			robots: [],
			tanks: [],
		});
	});

	test("the board draws each and keys them, with no delay notice", () => {
		const html = renderToStaticMarkup(
			<RadarBoard match={matchOn("mvm_coaltown")} radar={mvmRadar("40")} />
		);
		expect(html).toContain("1 of 1 up, 2 robots (1 giant), 1 tank");
		expect(html).not.toContain("live-radar-delay");
		expect(html).not.toContain("15 seconds");
		expect(html.match(/data-testid="radar-robot"/g)?.length).toBe(2);
		expect(html).toContain("lv-bot is-giant has-bomb");
		// On a mission the site does not know, a robot wears TF2's scoreboard
		// icon: its own, or its class's when the server names none. The merc
		// wears its class's, and the Tank is always its own picture.
		expect(
			radarExtras(mvmRadar("40"), map()).robots.map((robot) => robot.icon)
		).toEqual(["heavy_gru", "scout"]);
		for (const icon of ["heavy_gru", "scout", "soldier"]) {
			expect(html).toContain(`robots%2F${icon}.png`);
		}
		expect(html).toContain(robotHeadStillUrl("tank"));
		expect(html).toContain('class="lv-face is-red');
		// Each robot and Tank is a button: a click opens its card.
		expect(html.match(/<button[^>]*data-testid="radar-robot"/g)?.length).toBe(
			2
		);
		expect(html).toMatch(TANK_BUTTON);
		expect(html).toContain('aria-label="Giant Heavy, carrying the bomb"');
		expect(html).toContain('aria-label="Tank, 100% health"');
		expect(html).toContain('aria-label="Bomb hatch"');
		expect(html).not.toContain('data-testid="radar-bomb"');
		expect(html).toContain("Bomb carrier");
		expect(html).not.toContain("—");
	});

	test("a robot is its class icon on the map, and its own head on its card", () => {
		const giant = robotById("giant-heavy");
		const mission = MVM_MISSIONS.find(
			(each) => each.id === "mvm_coaltown_advanced"
		);
		const base = mvmRadar("40");
		const radar = {
			...base,
			robots: base.robots?.map((robot) =>
				robot.giant ? { ...robot, icon: "heavy_giant" } : robot
			),
		};
		const board = renderToStaticMarkup(
			<RadarBoard
				match={{
					...matchOn("mvm_coaltown"),
					missionTitle: mission?.name ?? "",
				}}
				radar={radar}
			/>
		);
		// The page header owns lv-head: on a robot or a Tank its padding and
		// dark ground cover the picture with a black square.
		expect(board).not.toContain("lv-head");
		expect(board).toContain("robots%2Fheavy_giant.png");
		expect(giant && board.includes(robotHeadStill(giant, mission?.id))).toBe(
			false
		);
		const [robot] = radarExtras(radar, map(), mission?.name).robots;
		if (!robot) {
			throw new Error("the radar has no robot");
		}
		const html = renderToStaticMarkup(
			<RadarCard
				onClose={() => undefined}
				pick={{ kind: "robot", robot }}
				top={false}
			/>
		);
		expect(giant && html.includes(robotHeadStill(giant, mission?.id))).toBe(
			true
		);
		expect(html).not.toContain("robots%2Fheavy_giant.png");
		// Its wave icon stays, as the head's badge.
		expect(html).toContain(
			'class="rhd__badge" decoding="async" draggable="false" height="32" loading="eager" src="/assets/renown/robots/heavy_giant.png"'
		);
		expect(html).toContain("lv-robohead");
	});

	test("a dropped bomb shows on the board with no delay line", () => {
		const html = renderToStaticMarkup(
			<RadarBoard match={matchOn("mvm_coaltown")} radar={mvmRadar(null)} />
		);
		expect(html).not.toContain("live-radar-delay");
		expect(html).toContain('data-testid="radar-bomb"');
	});

	test("they glide only for players who allow motion", () => {
		const motion = CSS.indexOf("prefers-reduced-motion: no-preference");
		expect(motion).toBeGreaterThan(0);
		expect(CSS.indexOf("transition")).toBeGreaterThan(motion);
	});

	test("on a phone the map leaves room for the team under it, which never covers it", () => {
		const phone = CSS.slice(CSS.indexOf("@media (max-width: 760px)"));
		expect(phone).toContain("--lv-radar-tall: min(100vw, 46svh);");
		expect(phone).not.toContain("sticky");
	});

	test("the list's lamp blinks only for players who allow motion", () => {
		const motion = WATCH_CSS.indexOf("prefers-reduced-motion: no-preference");
		expect(motion).toBeGreaterThan(0);
		expect(WATCH_CSS.indexOf("animation")).toBeGreaterThan(motion);
	});
});

describe("the watch page's address", () => {
	test("is /live/<serverId>", () => {
		expect(watchedServerId("/live/missions-chicago")).toBe("missions-chicago");
		expect(watchedServerId("/live/ab_12/")).toBe("ab_12");
		expect(watchedServerId("/live")).toBeNull();
		expect(watchedServerId("/live/a/b")).toBeNull();
		expect(watchedServerId("/live/bad.id")).toBeNull();
		expect(watchedServerId(null)).toBeNull();
	});

	test("opens the Live tab, like /live", () => {
		expect(locationState("/live")).toEqual({ tab: "live" });
		expect(locationState("/live/missions-chicago")).toEqual({ tab: "live" });
		expect(locationState("/live/a/b")).toBeNull();
	});
});

describe("the list", () => {
	function listed(over: Partial<WatchListMatch>): WatchListMatch {
		return {
			difficulty: null,
			mapId: "mvm_coaltown",
			maxPlayers: 6,
			missionTitle: "Cave-in",
			mode: "rift",
			phase: "wave",
			players: 4,
			playlistId: null,
			serverId: "missions-chicago",
			serverLabel: "Chicago",
			startedAt: "2026-12-12T14:00:00.000Z",
			wave: 3,
			waves: 7,
			...over,
		} as WatchListMatch;
	}

	function drawn(
		list: WatchListAnswer | null,
		now = "2026-12-12T14:05:00.000Z"
	): string {
		return renderToStaticMarkup(
			<WatchSeedProvider list={list}>
				<WatchList
					inMatch={false}
					now={Date.parse(now)}
					onOpenPlay={() => undefined}
				/>
			</WatchSeedProvider>
		);
	}

	test("is in the page's first HTML with its first photo asked for first", () => {
		const html = drawn({
			matches: [listed({}), listed({ serverId: "missions-dallas" })],
			recent: [],
		});
		expect(html.match(/data-testid="live-watch-match"/g)).toHaveLength(2);
		expect(html.match(/<img[^>]*fetchPriority="high"/gi)).toHaveLength(1);
		// No answer to start from: no word on the matches yet.
		const waiting = drawn(null);
		expect(waiting).not.toContain("live-watch-match");
		expect(waiting).not.toContain("live-watch-quiet");
	});

	test("a match's timer runs on until the next answer, on any device's clock", () => {
		const clock = (now: string, skewMs?: number) =>
			drawn(
				{
					matches: [
						listed({
							playedSeconds: 100,
							updatedAt: "2026-12-12T14:05:00.000Z",
						}),
					],
					recent: [],
					skewMs,
				},
				now
			).match(TIMER)?.[1];
		// The list is asked for every minute.
		expect(clock("2026-12-12T14:05:10.000Z")).toBe("1:50");
		expect(clock("2026-12-12T14:05:55.000Z")).toBe("2:35");
		expect(clock("2026-12-12T15:05:10.000Z", -3_600_000)).toBe("1:50");
	});

	test("goes from its heading to the matches, with no words between (#227)", () => {
		const html = drawn({ matches: [listed({})], recent: [] });
		expect(html).toContain("Live matches</h2></header><ul");
	});

	test("says how far each match is", () => {
		expect(watchProgress(listed({}))).toBe("Wave 3 of 7");
		expect(watchProgress(listed({ waves: 0 }))).toBe("Wave 3");
		expect(
			watchProgress(listed({ mode: "expedition", playlistId: "raid" }))
		).toBe("Wave 3 of 7");
		expect(
			watchProgress(listed({ mode: "expedition", playlistId: "expeditions" }))
		).toBe("Endless survival");
		// No playlist: a plain Expedition.
		expect(watchProgress(listed({ mode: "expedition" }))).toBe(
			"Endless survival"
		);
		expect(watchProgress(listed({ phase: "won" }))).toBe("Mission clear");
		expect(watchProgress(listed({ phase: "lost" }))).toBe("Overrun");
	});
});
