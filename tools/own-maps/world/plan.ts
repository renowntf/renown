// The world from above, drawn from the same data as its VMF:
//   bun tools/own-maps/world/plan.ts <out.svg>
// A drawn plan, not a picture of the game.

import { writeFile } from "node:fs/promises";
import type { Point } from "../solids";
import { check } from "./check";
import { type Hill, hills, landAt, relief, TUNNELS, trees } from "./hills";
import { MESAS } from "./mesas";
import { type Part, PLACES, type Place, partRing } from "./places";
import { toPng } from "./png";
import {
	along,
	BOMB_PATH,
	bridges,
	CAMPS,
	FIELDS,
	HATCH,
	LINES_OF_RAIL,
	lengthOf,
	MEASURES,
	PIPES,
	RIM,
	RIVER,
	RIVER_WIDTH,
	ROAD_WIDTH,
	ROADS,
	STARTS,
	WALK_SPEED,
	WORLD_HALF,
} from "./routes";

/** The paved middle of a place. */
const SQUARE = 330;
const PAGE = { high: 2320, wide: 2000 };
const MAP = { left: 20, size: 1960, top: 120 };
const SCALE = MAP.size / (WORLD_HALF * 2);

type Colour = readonly [number, number, number];

const LANDS: Record<"desert" | "farm" | "forest" | "snow", Colour> = {
	desert: [214, 142, 96],
	farm: [208, 186, 104],
	forest: [126, 148, 92],
	snow: [232, 238, 243],
};
const HILLS: typeof LANDS = {
	desert: [168, 88, 58],
	farm: [158, 138, 74],
	forest: [76, 100, 62],
	snow: [176, 190, 204],
};

const svg: string[] = [];
const px = ([x, y]: Point): Point => [
	MAP.left + (x + WORLD_HALF) * SCALE,
	MAP.top + (WORLD_HALF - y) * SCALE,
];
const spot = (at: Point) => px(at).map((value) => value.toFixed(1));
const path = (line: readonly Point[]) =>
	line.map((at, row) => `${row ? "L" : "M"}${spot(at).join(" ")}`).join("");
const css = (colour: Colour) => `rgb(${colour.map(Math.round).join(",")})`;
const lighter = (colour: Colour, by: number): Colour => [
	colour[0] + (by > 0 ? 255 - colour[0] : colour[0]) * by,
	colour[1] + (by > 0 ? 255 - colour[1] : colour[1]) * by,
	colour[2] + (by > 0 ? 255 - colour[2] : colour[2]) * by,
];

function landColour(at: Point, from: typeof LANDS): Colour {
	const land = landAt(...at);
	const mix = (channel: 0 | 1 | 2) =>
		(Object.keys(from) as (keyof typeof LANDS)[]).reduce(
			(sum, key) => sum + from[key][channel] * land[key],
			0
		);
	return [mix(0), mix(1), mix(2)];
}

const line = (points: readonly Point[], units: number, style: string) =>
	svg.push(
		`<path d="${path(points)}" fill="none" stroke-width="${(units * SCALE).toFixed(1)}" stroke-linejoin="round" ${style}/>`
	);

const text = (
	x: number,
	y: number,
	words: string,
	size: number,
	style = ""
) =>
	svg.push(
		`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" ${style}>${words}</text>`
	);

/** The land's colours, one pixel for 128 units: the browser smooths them out. */
function landPicture(): string {
	const side = 240;
	return toPng(side, (column, row) => [
		...landColour(
			[
				((column + 0.5) / side) * WORLD_HALF * 2 - WORLD_HALF,
				WORLD_HALF - ((row + 0.5) / side) * WORLD_HALF * 2,
			],
			LANDS
		),
		255,
	]);
}

/** The hills with light from the north-west, one pixel for each of the page. */
function hillPicture(stones: readonly Hill[]): string {
	const side = MAP.size;
	const high = relief(stones, side);
	const at = (column: number, row: number) =>
		high[
			Math.min(side - 1, Math.max(0, row)) * side +
				Math.min(side - 1, Math.max(0, column))
		] ?? 0;
	return toPng(side, (column, row) => {
		const own = at(column, row);
		if (own <= 0) {
			// The shadow a hill throws, to the south-east.
			for (let step = 2; step <= 20; step += 2) {
				if (at(column - step, row - step) > step * 45) {
					return [45, 22, 12, 92];
				}
			}
			return [0, 0, 0, 0];
		}
		const spot: Point = [
			(column + 0.5) / SCALE - WORLD_HALF,
			WORLD_HALF - (row + 0.5) / SCALE,
		];
		const slope =
			at(column + 1, row + 1) -
			at(column - 1, row - 1) +
			(at(column + 1, row) - at(column - 1, row)) * 0.5;
		const light = Math.max(-0.5, Math.min(0.34, slope / 620));
		const tone = -0.2 + Math.min(1, own / 1500) * 0.36 + light;
		return [
			...lighter(landColour(spot, HILLS), Math.max(-0.62, Math.min(0.5, tone))),
			255,
		];
	});
}

function drawTrees(stones: readonly Hill[]) {
	for (const at of trees(stones)) {
		const [x, y] = px(at);
		svg.push(
			`<circle cx="${x + 2}" cy="${y + 3}" r="6" fill="#1c2814" opacity="0.5"/><circle cx="${x}" cy="${y}" r="6" fill="#40592f"/><circle cx="${x - 1.5}" cy="${y - 1.5}" r="3" fill="#6b8a4f"/>`
		);
	}
}

function drawPart(place: Place, part: Part) {
	const ring = partRing(place, part);
	const [foot, high] = part.heights;
	const tall = Math.min(1, high / 1200);
	const fall = high * SCALE * 0.28;
	const shape = `d="${path(ring)}Z"`;
	if (high > 0) {
		svg.push(
			`<path ${shape} transform="translate(${fall.toFixed(1)} ${(fall * 1.15).toFixed(1)})" fill="#24150d" opacity="0.4"/>`
		);
	}
	const grey = Math.round(168 + tall * 80);
	const see = foot >= 250 ? 0.82 : 1;
	svg.push(
		`<path ${shape} fill="rgb(${grey},${grey},${grey + 4})" fill-opacity="${see}" stroke="#33363b" stroke-width="1.6"/>`
	);
	if (part.kind === "ramp") {
		const [a, b, c, d] = ring as [Point, Point, Point, Point];
		const half = (p: Point, q: Point): Point => [
			(p[0] + q[0]) / 2,
			(p[1] + q[1]) / 2,
		];
		line([half(a, d), half(b, c)], 26, 'stroke="#33363b" marker-end="url(#up)"');
	}
}

function drawWays() {
	line(RIVER, RIVER_WIDTH + 260, 'stroke="#8d5636" stroke-opacity="0.55"');
	line(RIVER, RIVER_WIDTH, 'stroke="#4f8fae"');
	line(RIVER, RIVER_WIDTH * 0.45, 'stroke="#79b3cb" stroke-opacity="0.7"');
	for (const { at, size, turn } of FIELDS) {
		const [x, y] = px(at);
		const [w, h] = [size[0] * SCALE, size[1] * SCALE];
		svg.push(
			`<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" transform="rotate(${-turn} ${x} ${y})" fill="url(#crops)" stroke="#8b7a35" stroke-width="2"/>`
		);
	}
	for (const camp of CAMPS) {
		if (camp.gate) {
			line([camp.at, camp.gate], 240, 'stroke="#c9a884" stroke-linecap="round"');
		}
	}
	for (const road of ROADS) {
		line(road.line, ROAD_WIDTH + 70, 'stroke="#6b4a35" stroke-linecap="round"');
	}
	for (const road of ROADS) {
		line(road.line, ROAD_WIDTH, 'stroke="#ead9b8" stroke-linecap="round"');
	}
	for (const place of PLACES) {
		const [x, y] = px(place.at);
		if (place.key !== "2fort") {
			svg.push(
				`<circle cx="${x}" cy="${y}" r="${SQUARE * SCALE}" fill="#ead9b8"/>`
			);
		}
	}
	for (const rail of LINES_OF_RAIL) {
		line(rail, 200, 'stroke="#4a3526" stroke-dasharray="3 5"');
		line(rail, 110, 'stroke="#2b2b2e"');
		line(rail, 50, 'stroke="#b9a58d"');
	}
	for (const bridge of bridges()) {
		const [x, y] = px(bridge.at);
		const [w, h] = [1000 * SCALE, (bridge.name === "road" ? 440 : 280) * SCALE];
		svg.push(
			`<g transform="rotate(${-bridge.degrees} ${x} ${y})"><path d="M${x - w / 2} ${y - h / 2}h${w}M${x - w / 2} ${y + h / 2}h${w}" stroke="#3b2a1e" stroke-width="4"/></g>`
		);
	}
}

function drawTunnels() {
	for (const tunnel of TUNNELS) {
		const middle = tunnel.line[4] as Point;
		const colour = landColour(middle, HILLS);
		line(tunnel.line, 1150, `stroke="${css(lighter(colour, -0.2))}"`);
		line(tunnel.line, 860, `stroke="${css(lighter(colour, 0.06))}"`);
		line(
			tunnel.line,
			ROAD_WIDTH,
			'stroke="#1f1510" stroke-opacity="0.75" stroke-dasharray="9 6"'
		);
	}
}

function drawMesas() {
	for (const { at, height, ring } of MESAS) {
		const colour = landColour(at, HILLS);
		svg.push(
			`<path d="${path(ring)}Z" fill="${css(lighter(colour, height / 8000))}" stroke="${css(lighter(colour, -0.35))}" stroke-width="3"/>`
		);
	}
}

function drawPipes() {
	for (const pipe of PIPES) {
		svg.push('<g transform="translate(4 6)" opacity="0.35">');
		line(pipe, 130, 'stroke="#24150d"');
		svg.push("</g>");
		line(pipe, 130, 'stroke="#4d5a52"');
		line(pipe, 80, 'stroke="#9db3a4"');
	}
}

const tag = (at: Point, words: string, fill: string, shape: "disc" | "box") => {
	const [x, y] = px(at);
	svg.push(
		shape === "disc"
			? `<circle cx="${x}" cy="${y}" r="17" fill="${fill}" stroke="#fff" stroke-width="3"/>`
			: `<rect x="${x - 18}" y="${y - 13}" width="36" height="26" rx="5" fill="${fill}" stroke="#fff" stroke-width="2.5"/>`
	);
	text(x, y + 6, words, 17, 'fill="#fff" font-weight="700" text-anchor="middle"');
};

function hatchMark([x, y]: Point) {
	svg.push(
		`<circle cx="${x}" cy="${y}" r="17" fill="#1b1b1b" stroke="#ffcc33" stroke-width="5"/><path d="M${x - 7} ${y - 7}l14 14m0 -14l-14 14" stroke="#ffcc33" stroke-width="4"/>`
	);
}

const BOMB = 'stroke="#d4145a" stroke-dasharray="16 9"';
const BLU = "#3f6f95";
const RED = "#b3352f";
const MEASURE = "#6a3d9a";

function drawTest() {
	line(BOMB_PATH, 95, `${BOMB} marker-end="url(#bomb)"`);
	hatchMark(px(HATCH));
	for (const camp of CAMPS) {
		const [x, y] = px(camp.at);
		svg.push(
			`<circle cx="${x}" cy="${y}" r="${470 * SCALE}" fill="${BLU}" fill-opacity="0.35" stroke="${BLU}" stroke-width="3"/>`
		);
		tag(camp.at, camp.label, BLU, "disc");
	}
	for (const start of STARTS) {
		tag(start.at, start.label, RED, "disc");
	}
	for (const measure of MEASURES) {
		tag(measure.at, measure.label, MEASURE, "box");
	}
}

const walk = (units: number) => Math.round(units / WALK_SPEED);

function drawNames() {
	for (const road of ROADS) {
		// The middle of the road that is outside both places.
		const all = lengthOf(road.line);
		const radius = (key: string) =>
			PLACES.find((one) => one.key === key)?.radius ?? 0;
		const from = radius(road.from);
		const half = (from + (all - from - radius(road.to)) / 2) / all;
		const [dark, light] = road.tunnel ?? [2, 2];
		const free = half > dark - 0.06 && half < light + 0.06 ? light + 0.07 : half;
		const middle = along(road.line, free).at;
		const onBridge = bridges().some(
			({ at }) => Math.hypot(at[0] - middle[0], at[1] - middle[1]) < 700
		);
		const part = onBridge ? free + 0.14 : free;
		const [x, y] = px(along(road.line, part).at);
		svg.push(
			`<rect x="${x - 23}" y="${y - 13}" width="46" height="25" rx="12" fill="#fffdf6" stroke="#6b4a35" stroke-width="1.5"/>`
		);
		text(x, y + 6, `${walk(all)} s`, 17, 'fill="#3b2a1e" font-weight="700" text-anchor="middle"');
	}
	for (const place of PLACES) {
		const [x, y] = px([
			place.at[0] + place.label[0],
			place.at[1] + place.label[1],
		]);
		const wide = Math.max(place.name.length * 15.5, place.heart.length * 8.6) + 22;
		svg.push(
			`<rect x="${x - wide / 2}" y="${y - 27}" width="${wide}" height="54" rx="6" fill="#221a15" fill-opacity="0.86"/>`
		);
		text(x, y - 2, place.name, 26, 'fill="#fff" font-weight="700" text-anchor="middle"');
		text(x, y + 18, place.heart, 16, 'fill="#f0dcc0" text-anchor="middle"');
	}
}

const number = (value: number) => Math.round(value).toLocaleString("en-US");

function drawLegend(longest: number, share: number) {
	const top = MAP.top + MAP.size + 34;
	const ink = 'fill="#2b211b"';
	const rows: [draw: (x: number, y: number) => void, words: string][][] = [
		[
			[(x, y) => swatch(x, y, LANDS.desert, HILLS.desert), "red desert and its hills"],
			[(x, y) => swatch(x, y, LANDS.snow, HILLS.snow), "snow"],
			[(x, y) => swatch(x, y, LANDS.farm, HILLS.farm), "farmland, striped: fields"],
			[(x, y) => swatch(x, y, LANDS.forest, HILLS.forest), "forest"],
			[(x, y) => bar(x, y, 'stroke="#4f8fae" stroke-width="16"'), "river, ankle deep"],
		],
		[
			[(x, y) => bar(x, y, 'stroke="#ead9b8" stroke-width="16"', "#6b4a35"), "road, with walking time"],
			[(x, y) => bar(x, y, 'stroke="#b9a58d" stroke-width="5"', "#2b2b2e"), "rails"],
			[(x, y) => bar(x, y, 'stroke="#9db3a4" stroke-width="7"', "#4d5a52"), "pipeline on posts"],
			[(x, y) => bar(x, y, 'stroke="#1f1510" stroke-width="16" stroke-dasharray="9 6"'), "tunnel under a hill"],
			[(x, y) => svg.push(`<rect x="${x}" y="${y - 12}" width="46" height="22" fill="#c8c8cc" stroke="#33363b" stroke-width="2"/>`), "grey block, lighter is taller"],
		],
		[
			[(x, y) => dot(x, y, BLU, "R1"), "robot spawn"],
			[(x, y) => dot(x, y, RED, "S1"), "player start, S1 in the test"],
			[(x, y) => bar(x, y, `${BOMB} stroke-width="6"`), "bomb path, tank from Badlands"],
			[(x, y) => hatchMark([x + 23, y]), "hatch"],
			[(x, y) => dot(x, y, MEASURE, "M1"), "frame rate and load read here"],
		],
	];
	for (const [column, entries] of rows.entries()) {
		for (const [row, [draw, words]] of entries.entries()) {
			const [x, y] = [30 + column * 385, top + 10 + row * 40];
			draw(x, y);
			text(x + 62, y + 7, words, 20, ink);
		}
	}
	const left = 1195;
	const unit = 1000 * SCALE;
	for (let step = 0; step < 10; step++) {
		svg.push(
			`<rect x="${left + step * unit}" y="${top + 26}" width="${unit}" height="14" fill="${step % 2 ? "#fff" : "#2b211b"}" stroke="#2b211b" stroke-width="2"/>`
		);
	}
	for (const thousand of [0, 2000, 5000, 10_000]) {
		const x = left + thousand * SCALE;
		text(x, top + 14, number(thousand), 18, `${ink} text-anchor="middle"`);
		text(x, top + 64, `${walk(thousand)} s`, 18, `${ink} text-anchor="middle"`);
	}
	text(left + 10_000 * SCALE + 16, top + 14, "units", 18, `${ink} dx="18"`);
	text(left + 10_000 * SCALE + 16, top + 64, `walk at ${WALK_SPEED}/s`, 18, `${ink} dx="10"`);
	const facts = [
		`World: ${number(WORLD_HALF * 2)} units across. The engine ends at 32,768.`,
		`Edge to edge on foot: ${walk(RIM * 2)} s. Bomb path: ${number(lengthOf(BOMB_PATH))} units.`,
		`Open ground: ${Math.round(share * 100)}% of the world. Longest view: ${number(longest)} units.`,
	];
	for (const [row, words] of facts.entries()) {
		text(left - 10, top + 108 + row * 31, words, 20, ink);
	}
}

const bar = (x: number, y: number, style: string, edge?: string) => {
	if (edge) {
		svg.push(`<path d="M${x} ${y}h46" stroke="${edge}" stroke-width="20"/>`);
	}
	svg.push(`<path d="M${x} ${y}h46" ${style}/>`);
};
const swatch = (x: number, y: number, ground: Colour, hill: Colour) =>
	svg.push(
		`<rect x="${x}" y="${y - 12}" width="46" height="24" fill="${css(ground)}" stroke="#2b211b"/><path d="M${x + 23} ${y - 12}h23v24h-23z" fill="${css(hill)}"/>`
	);
const dot = (x: number, y: number, fill: string, words: string) => {
	svg.push(`<rect x="${x + 5}" y="${y - 14}" width="36" height="28" rx="${fill === MEASURE ? 5 : 14}" fill="${fill}"/>`);
	text(x + 23, y + 6, words, 16, 'fill="#fff" font-weight="700" text-anchor="middle"');
};

function draw(): { page: string; wrong: string[] } {
	const stones = hills();
	const { longest, share, wrong } = check(stones);
	svg.push(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.wide}" height="${PAGE.high}" viewBox="0 0 ${PAGE.wide} ${PAGE.high}" font-family="'Segoe UI', 'DejaVu Sans', sans-serif">`,
		`<defs><filter id="soft"><feGaussianBlur stdDeviation="5"/></filter>
<clipPath id="map"><rect x="${MAP.left}" y="${MAP.top}" width="${MAP.size}" height="${MAP.size}"/></clipPath>
<pattern id="crops" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 0h12v12h-12z" fill="#c9b04f"/><path d="M0 3h12" stroke="#7f8a35" stroke-width="5"/></pattern>
<marker id="bomb" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3" markerHeight="3" orient="auto"><path d="M0 0L10 5L0 10z" fill="#d4145a"/></marker>
<marker id="up" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#33363b"/></marker></defs>`,
		`<rect width="${PAGE.wide}" height="${PAGE.high}" fill="#f4eadb"/>`
	);
	text(24, 56, "The world for Expeditions: grey version, layout", 42, 'fill="#2b211b" font-weight="700"');
	text(24, 94, "A drawn plan made from the map's own data, not an in-game picture. North is up.", 24, 'fill="#6b4a35"');
	svg.push(
		'<g clip-path="url(#map)">',
		`<image x="${MAP.left}" y="${MAP.top}" width="${MAP.size}" height="${MAP.size}" preserveAspectRatio="none" href="data:image/png;base64,${landPicture()}"/>`
	);
	drawWays();
	svg.push(
		`<image x="${MAP.left}" y="${MAP.top}" width="${MAP.size}" height="${MAP.size}" href="data:image/png;base64,${hillPicture(stones)}"/>`
	);
	drawTrees(stones);
	drawTunnels();
	drawPipes();
	drawMesas();
	for (const place of PLACES) {
		for (const part of place.parts) {
			drawPart(place, part);
		}
	}
	drawTest();
	drawNames();
	svg.push(
		"</g>",
		`<rect x="${MAP.left}" y="${MAP.top}" width="${MAP.size}" height="${MAP.size}" fill="none" stroke="#2b211b" stroke-width="3"/>`
	);
	drawLegend(longest.far, share);
	svg.push("</svg>");
	return { page: svg.join("\n"), wrong };
}

if (import.meta.main) {
	const [out] = process.argv.slice(2);
	if (!out) {
		console.error("usage: bun tools/own-maps/world/plan.ts <out.svg>");
		process.exit(2);
	}
	const { page, wrong } = draw();
	await writeFile(out, page);
	for (const words of wrong) {
		console.error(words);
	}
	process.exitCode = wrong.length > 0 ? 1 : 0;
}
