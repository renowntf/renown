import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LiveMatch, LiveRadar } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as RadarModule from "./live-board-radar";
import type * as CardModule from "./live-radar-card";
import { RADAR_MAPS } from "./live-radar-maps.generated";
import type * as MarkersModule from "./live-radar-markers";
import type * as ObjectiveModule from "./live-radar-objective";

// The objective on the radar: Attack on Teufort's payload cart, its track
// and checkpoints, and Renown's own goals, each in the words of the mode
// that runs. A payload match never says Bomb or Hatch. Example data only.

let RadarBoard: typeof RadarModule.RadarBoard;
let RadarCard: typeof CardModule.RadarCard;
let radarExtras: typeof MarkersModule.radarExtras;
let findRadarPick: typeof MarkersModule.findRadarPick;
let radarObjective: typeof ObjectiveModule.radarObjective;
let radarPointWords: typeof ObjectiveModule.radarPointWords;
let goalWords: typeof ObjectiveModule.goalWords;

const CSS = readFileSync(
	join(import.meta.dir, "../../styles/live/radar-objective.css"),
	"utf8"
);
const CART_BUTTON = /<button[^>]*data-testid="radar-cart"/;
/** What only Mann vs. Machine says. */
const MVM_WORDS = /Bomb|Hatch/;
const LIVE_CSS = readFileSync(
	join(import.meta.dir, "../../styles/live.css"),
	"utf8"
);

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ RadarBoard } = await import("./live-board-radar"));
	({ RadarCard } = await import("./live-radar-card"));
	({ findRadarPick, radarExtras } = await import("./live-radar-markers"));
	({ goalWords, radarObjective, radarPointWords } = await import(
		"./live-radar-objective"
	));
}, 30_000);

function map() {
	const found = RADAR_MAPS.pl_upward;
	if (!found) {
		throw new Error("pl_upward has no radar");
	}
	return found;
}

/** A spot by its share of the picture, from the left and the top. */
function at(left: number, top: number) {
	const m = map();
	return {
		x: m.x0 + m.width * m.cell * left,
		y: m.y0 - m.height * m.cell * top,
	};
}

function payloadRadar(): LiveRadar {
	return {
		at: "2026-12-14T10:00:00.000Z",
		cart: { progress: 0.426, pushers: 2, ...at(0.4, 0.5) },
		mapId: "pl_upward",
		objective: "payload",
		players: [
			{ alive: true, classId: "soldier", id: "3", ...at(0.2, 0.2), yaw: 0 },
		],
		points: [
			{ index: 1, owner: "red", ...at(0.7, 0.3) },
			{ index: 0, owner: "blu", ...at(0.3, 0.5) },
		],
		robots: [
			{ classId: "heavy", giant: false, id: "40", ...at(0.41, 0.5), yaw: 0 },
		],
		tanks: [],
		track: [at(0.1, 0.5), at(0.3, 0.5), at(0.7, 0.3), at(0.9, 0.1)],
		wave: 1,
	};
}

function matchOn(mapId: string): LiveMatch {
	return { mapId, players: [], serverId: "ab12" } as unknown as LiveMatch;
}

describe("the objective's markers", () => {
	test("place the cart, the track and the checkpoints in order", () => {
		const marks = radarObjective(payloadRadar(), map());
		expect(marks.cart).toEqual({
			left: 40,
			progress: 0.426,
			pushers: 2,
			top: 50,
		});
		expect(marks.track).toBe("10,50 30,50 70,30 90,10");
		expect(marks.points.map((point) => [point.index, point.label])).toEqual([
			[0, "Checkpoint taken"],
			[1, "Checkpoint"],
		]);
		expect(marks.words.point).toBe("Checkpoint");
	});

	test("a point is named for who holds it, in the objective's words", () => {
		expect(radarPointWords("payload", "blu")).toBe("Checkpoint taken");
		expect(radarPointWords("payload", null)).toBe("Checkpoint");
		expect(radarPointWords("points", "red")).toBe("Control point, RED");
		expect(radarPointWords("koth", null)).toBe("Hill");
	});

	test("a report with no objective draws none of it", () => {
		const marks = radarObjective(
			{
				...payloadRadar(),
				cart: undefined,
				objective: undefined,
				points: undefined,
				track: undefined,
			},
			map()
		);
		expect(marks).toEqual({
			cart: null,
			goals: [],
			objective: null,
			points: [],
			track: null,
			words: { carried: "Bomb", drop: "Hatch", point: "Control point" },
		});
	});

	test("goals say how far along they are", () => {
		const marks = radarObjective(
			{
				...payloadRadar(),
				goals: [
					{ health: 80, kind: "civilian", maxHealth: 125, ...at(0.5, 0.5) },
					{ down: true, kind: "courier", ...at(0.5, 0.5) },
					{ kind: "drop", progress: 0.25, ...at(0.9, 0.9) },
					{ kind: "raid", label: "B", progress: 0.6, ...at(0.6, 0.6) },
					{ kind: "extract", ...at(0.1, 0.1) },
				],
				objective: undefined,
			},
			map()
		);
		expect(marks.goals.map(goalWords)).toEqual([
			"Civilian",
			"Courier, down",
			"Drop point, 25% of the way",
			"Raid point B, 60% taken",
			"Teleporter",
		]);
		expect(marks.goals[0]?.health).toEqual({ max: 125, now: 80 });
	});

	test("the cart and a goal are picked like any marker, and leave with it", () => {
		const radar = {
			...payloadRadar(),
			goals: [{ kind: "extract" as const, ...at(0.1, 0.1) }],
		};
		const extras = radarExtras(radar, map());
		expect(
			findRadarPick({ id: "cart", kind: "cart", look: "" }, [], extras, null)
				?.kind
		).toBe("cart");
		expect(
			findRadarPick(
				{ id: "extract:", kind: "goal", look: "" },
				[],
				extras,
				null
			)?.kind
		).toBe("goal");
		const gone = radarExtras({ ...radar, cart: null, goals: [] }, map());
		expect(
			findRadarPick({ id: "cart", kind: "cart", look: "" }, [], gone, null)
		).toBeNull();
	});
});

describe("the payload board", () => {
	test("draws the cart, its track and the checkpoints, and never a bomb", () => {
		const html = renderToStaticMarkup(
			<RadarBoard match={matchOn("pl_upward")} radar={payloadRadar()} />
		);
		expect(html).toContain("1 of 1 up, 1 robot, cart 42%");
		expect(html).toMatch(CART_BUTTON);
		expect(html).toContain(
			'aria-label="Payload cart, 42% of the way, 2 pushing"'
		);
		expect(html).toContain('data-testid="radar-track"');
		expect(html.match(/data-testid="radar-point"/g)?.length).toBe(2);
		expect(html).toContain("lv-point is-blu");
		// The key names what is on the map, in the payload's words.
		expect(html).toContain("Payload cart</li>");
		expect(html).toContain("Checkpoint taken</li>");
		expect(html).toContain("Checkpoint</li>");
		expect(html).not.toMatch(MVM_WORDS);
		expect(html).not.toContain("radar-hatch");
	});

	test("an intel map names the intel and its capture zone", () => {
		const radar: LiveRadar = {
			...payloadRadar(),
			bomb: { carrierId: "40", ...at(0.41, 0.5) },
			cart: undefined,
			hatch: at(0.9, 0.9),
			objective: "intel",
			points: undefined,
			track: undefined,
		};
		const html = renderToStaticMarkup(
			<RadarBoard match={matchOn("pl_upward")} radar={radar} />
		);
		expect(html).toContain('aria-label="Heavy, carrying the intel"');
		expect(html).toContain("Intel carrier");
		expect(html).toContain('aria-label="Capture zone"');
		expect(html).not.toMatch(MVM_WORDS);
	});

	test("Renown's goals show with their own key", () => {
		const radar: LiveRadar = {
			...payloadRadar(),
			cart: undefined,
			goals: [
				{ health: 80, kind: "civilian", maxHealth: 125, ...at(0.5, 0.5) },
				{ kind: "drop", progress: 0.25, ...at(0.9, 0.9) },
			],
			objective: undefined,
			points: undefined,
			track: undefined,
		};
		const html = renderToStaticMarkup(
			<RadarBoard match={matchOn("pl_upward")} radar={radar} />
		);
		expect(html.match(/<button[^>]*data-testid="radar-goal"/g)?.length).toBe(2);
		expect(html).toContain("Civilian</li>");
		expect(html).toContain("Drop point</li>");
		expect(html).not.toContain("radar-cart");
	});

	test("the cart's card says how far it went and who pushes it", () => {
		const extras = radarExtras(payloadRadar(), map());
		const pick = findRadarPick(
			{ id: "cart", kind: "cart", look: "" },
			[],
			extras,
			null
		);
		if (!pick) {
			throw new Error("no cart");
		}
		const html = renderToStaticMarkup(
			<RadarCard onClose={() => undefined} pick={pick} top={false} />
		);
		expect(html).toContain("Payload cart");
		expect(html).toContain("42%");
		expect(html).toContain("Pushing");
		const quiet = findRadarPick(
			{ id: "cart", kind: "cart", look: "" },
			[],
			radarExtras(
				{ ...payloadRadar(), cart: { progress: 0.1, ...at(0.1, 0.5) } },
				map()
			),
			null
		);
		if (!quiet) {
			throw new Error("no cart");
		}
		const older = renderToStaticMarkup(
			<RadarCard onClose={() => undefined} pick={quiet} top={false} />
		);
		// A server that cannot count the pushers says nothing of them.
		expect(older).not.toContain("Pushing");
	});

	test("its markers glide only for players who allow motion, and the styles load", () => {
		const motion = CSS.indexOf("prefers-reduced-motion: no-preference");
		expect(motion).toBeGreaterThan(0);
		expect(CSS.indexOf("transition")).toBeGreaterThan(motion);
		expect(
			LIVE_CSS.indexOf('@import "./live/radar-objective.css";')
		).toBeGreaterThan(LIVE_CSS.indexOf('@import "./live/radar-mvm.css";'));
	});
});
