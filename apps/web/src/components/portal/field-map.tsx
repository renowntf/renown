"use client";

// The Mann Co. field map: every site a playlist can run on, on a painted
// survey sheet of the Badlands laid out like TF2's own Map of Badlands. The chosen playlist's sites this rotation are
// photo pins joined by a length of twine; the other sites are inked dots with
// a paper label that say which other playlist is there and whether the chosen
// one arrives next. All positions are in map units: the sheet is 1000 wide and
// 700 tall, and the painting in /assets/art/badlands.webp has the same shape.

import type {
	ActivityServer,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
} from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { mapHeroImage } from "../playlist-data";
import { FIELD_MAP_IMAGE_URL, Glyph, ROBOT_IMAGE_URL } from "./shared";

type Point = readonly [number, number];

/** Where each site sits. The sheet follows TF2's own Map of Badlands (the
 * one taped up on the Engineer Update page): the Hale River down the west,
 * the Gravel Sea beside it, the Thunder Mountains ringing Badwater Basin,
 * the Badwater Pipeline running north-east to Teufort, and Mann's Land in
 * the south. 2Fort sits at Teufort and Viaduct up in the Thunder Mountains;
 * the Mann Co. sites spread over the desert. The robot stands over the
 * south-east corner, so no site is placed there. */
const SITES: Readonly<Record<string, Point>> = {
	cp_badlands: [444, 396],
	cp_foundry: [561, 460],
	ctf_2fort: [852, 192],
	koth_viaduct: [646, 105],
	mvm_bigrock: [171, 425],
	mvm_coaltown: [329, 216],
	mvm_decoy: [434, 544],
	mvm_doublecross: [580, 604],
	mvm_ghost_town: [128, 322],
	mvm_goldshade: [298, 513],
	mvm_hideout: [392, 301],
	mvm_mannhattan: [906, 300],
	mvm_mannworks: [679, 524],
	mvm_rottenburg: [92, 542],
	mvm_steeltrap: [793, 322],
	pl_upward: [721, 237],
};

/** Room for maps added later that have no drawn site yet. */
const SPARE_SITES: readonly Point[] = [
	[255, 615],
	[480, 165],
	[612, 377],
	[230, 250],
];

/** The Well, a waypoint of the pipeline. */
const WELL: Point = [273, 381];

/** Lore towns from the Map of Badlands that are not playable sites. */
const LANDMARKS: readonly { at: Point; name: string }[] = [
	{ at: WELL, name: "The Well" },
	{ at: [301, 321], name: "Gravelpit" },
];

/** The Badwater Pipeline, drawn as a pipe like on the original map: from
 * the west edge past The Well, south of the basin, up to Teufort. */
const PIPELINE: readonly (readonly (string | Point)[])[] = [
	[
		[-20, 436],
		WELL,
		"cp_badlands",
		[594, 333],
		"pl_upward",
		[782, 167],
		[1020, 110],
	],
	["pl_upward", "ctf_2fort"],
	["pl_upward", "mvm_steeltrap", "mvm_mannhattan", [1020, 375]],
];

/** The rail lines that tie the other sites to the pipeline. */
const RAILS: readonly (readonly (string | Point)[])[] = [
	["mvm_ghost_town", "mvm_coaltown", "mvm_hideout", "cp_badlands"],
	[WELL, "mvm_bigrock", "mvm_rottenburg", [-20, 600]],
	["mvm_bigrock", "mvm_goldshade", "mvm_decoy", "mvm_doublecross"],
	["cp_badlands", "cp_foundry", "mvm_mannworks"],
	["cp_badlands", "mvm_decoy"],
	["koth_viaduct", [679, 167], "pl_upward"],
];

/** Where a line crosses the river. */
const BRIDGES: readonly Point[] = [[50, 424]];

/** The painted Hale River, traced so the water can be seen to move. */
const RIVER: readonly Point[] = [
	[434, 10],
	[426, 30],
	[379, 86],
	[345, 155],
	[282, 177],
	[207, 164],
	[164, 152],
	[126, 158],
	[79, 186],
	[67, 236],
	[95, 292],
	[57, 355],
	[54, 405],
	[73, 461],
	[45, 530],
	[20, 592],
	[5, 625],
];

/** Where the robots push in from the south-east. */
const ADVANCES = [
	"M842,600 C772,642 672,640 604,612",
	"M800,440 C772,474 742,496 704,516",
] as const;

const GRID_COLUMNS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
const GRID_ROWS = ["1", "2", "3", "4", "5", "6"] as const;

function place([x, y]: Point): CSSProperties {
	return { "--x": `${x / 10}%`, "--y": `${y / 7}%` } as CSSProperties;
}

/** A pin near the west or east edge, whose name tag must not hang off the
 * sheet when the map is small. */
function edgeOf([x]: Point): "e" | "w" | undefined {
	if (x < 160) {
		return "w";
	}
	return x > 840 ? "e" : undefined;
}

function siteLabel(mapId: string, entry?: PlaylistEntry): string {
	return findMapById(mapId)?.label ?? entry?.mapLabel ?? mapId;
}

/** A smooth line through the points (a Catmull-Rom spline as Bezier curves). */
function smoothPath(points: readonly Point[]): string {
	const first = points[0];
	if (!first) {
		return "";
	}
	let d = `M${first[0]},${first[1]}`;
	for (let index = 0; index < points.length - 1; index += 1) {
		const before = points[index - 1] ?? points[index];
		const from = points[index];
		const to = points[index + 1];
		const after = points[index + 2] ?? to;
		if (!(before && from && to && after)) {
			continue;
		}
		const c1x = from[0] + (to[0] - before[0]) / 6;
		const c1y = from[1] + (to[1] - before[1]) / 6;
		const c2x = to[0] - (after[0] - from[0]) / 6;
		const c2y = to[1] - (after[1] - from[1]) / 6;
		d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${to[0]},${to[1]}`;
	}
	return d;
}

/** Twine from pin to pin: from the westmost pin, always on to the nearest
 * pin not yet tied, so the string does not cross the whole sheet. */
function twinePath(pins: readonly Point[]): string {
	const left = [...pins].sort((a, b) => a[0] - b[0]);
	let at = left.shift();
	if (!at) {
		return "";
	}
	let d = `M${at[0]},${at[1]}`;
	while (left.length > 0) {
		const from: Point = at;
		left.sort(
			(a, b) =>
				Math.hypot(a[0] - from[0], a[1] - from[1]) -
				Math.hypot(b[0] - from[0], b[1] - from[1])
		);
		at = left.shift();
		if (!at) {
			break;
		}
		d += ` L${at[0]},${at[1]}`;
	}
	return d;
}

function linePath(line: readonly (string | Point)[]): string {
	return smoothPath(
		line.flatMap((stop): Point[] => {
			if (typeof stop !== "string") {
				return [stop];
			}
			const site = SITES[stop];
			return site ? [site] : [];
		})
	);
}

const RAIL_PATHS = RAILS.map(linePath);
const PIPE_PATHS = PIPELINE.map(linePath);
const RIVER_PATH = smoothPath(RIVER);

/** Everything inked or printed on the sheet over the painting. It never
 * changes, so it holds no data. */
function FieldInk() {
	return (
		<>
			<defs>
				<filter height="100%" id="fm-grain" width="100%" x="0" y="0">
					<feTurbulence
						baseFrequency=".85"
						numOctaves="2"
						seed="7"
						type="fractalNoise"
					/>
					<feColorMatrix
						type="matrix"
						values="0 0 0 0 .2  0 0 0 0 .14  0 0 0 0 .08  0 0 0 .55 -.14"
					/>
				</filter>
				<marker
					id="fm-head"
					markerHeight="2.5"
					markerUnits="strokeWidth"
					markerWidth="2.5"
					orient="auto"
					refX="2.6"
					refY="5"
					viewBox="0 0 10 10"
				>
					<path d="M0 0 10 5 0 10z" fill="#b8383b" />
				</marker>
				<marker
					id="fm-head-edge"
					markerHeight="2.5"
					markerUnits="strokeWidth"
					markerWidth="2.5"
					orient="auto"
					refX="3.6"
					refY="5"
					viewBox="0 0 10 10"
				>
					<path d="M0 0 10 5 0 10z" fill="#fbf1d6" />
				</marker>
			</defs>

			<g className="fm-grid">
				<path d="M125,30V670M250,30V670M375,30V670M500,30V670M625,30V670M750,30V670M875,30V670" />
				<path d="M30,116H970M30,233H970M30,350H970M30,466H970M30,583H970" />
			</g>

			<path className="fm-flow" d={RIVER_PATH} />

			<g fill="none">
				{RAIL_PATHS.map((d) => (
					<path className="fm-rail-bed" d={d} key={`bed-${d}`} />
				))}
				{RAIL_PATHS.map((d) => (
					<path className="fm-rail" d={d} key={`rail-${d}`} />
				))}
				{RAIL_PATHS.map((d) => (
					<path className="fm-tie" d={d} key={`tie-${d}`} />
				))}
				{/* Bridges carry the rails over the river. */}
				{BRIDGES.map(([x, y]) => (
					<path
						className="fm-bridge"
						d="M-13,-11l5,4h16l5,-4M-13,11l5,-4h16l5,4"
						key={`bridge-${x}-${y}`}
						transform={`translate(${x} ${y}) rotate(-30)`}
					/>
				))}
				{/* The Badwater Pipeline: a pipe in segments, as on the original. */}
				{PIPE_PATHS.map((d) => (
					<path className="fm-pipe-bed" d={d} key={`pbed-${d}`} />
				))}
				{PIPE_PATHS.map((d) => (
					<path className="fm-pipe" d={d} key={`pipe-${d}`} />
				))}
				{PIPE_PATHS.map((d) => (
					<path className="fm-pipe-core" d={d} key={`pcore-${d}`} />
				))}
				{PIPE_PATHS.map((d) => (
					<path className="fm-pipe-joint" d={d} key={`pjoint-${d}`} />
				))}
				<path
					d="M594,333 C628,313 660,292 708,250"
					id="fm-pipe-label"
					stroke="none"
				/>
			</g>

			{/* The place names of the Map of Badlands, inked on the sheet. */}
			<g className="fm-names">
				<text className="fm-names__big" x="632" y="405">
					BADLANDS
				</text>
				<text className="fm-names__region" x="530" y="74">
					Thunder Mountains
				</text>
				<text className="fm-names__region" x="562" y="216">
					<tspan x="562">Badwater</tspan>
					<tspan dy="17" x="562">
						Basin
					</tspan>
				</text>
				<text className="fm-names__region fm-names__wide" x="176" y="240">
					<tspan x="176">The</tspan>
					<tspan dy="20" x="176">
						Gravel Sea
					</tspan>
				</text>
				<text
					className="fm-names__water"
					transform="rotate(-57 386 72)"
					x="386"
					y="72"
				>
					Hale River
				</text>
				<text className="fm-names__big fm-names__south" x="340" y="630">
					MANN'S LAND
				</text>
				<text className="fm-names__town" x="852" y="154">
					Teufort
				</text>
				<text className="fm-names__pipe" dy="-9">
					<textPath href="#fm-pipe-label" startOffset="50%">
						Badwater Pipeline
					</textPath>
				</text>
				{LANDMARKS.map(({ at: [x, y], name }) => (
					<g key={name} transform={`translate(${x} ${y})`}>
						<path
							className="fm-names__house"
							d="M-9,4V-4L-4,-9L1,-4V4ZM1,4V-2H9V4Z"
						/>
						<text className="fm-names__town" x="0" y="20">
							{name}
						</text>
					</g>
				))}
			</g>

			<g fill="none">
				{ADVANCES.map((d) => (
					<path
						className="fm-push-edge"
						d={d}
						key={`edge-${d}`}
						markerEnd="url(#fm-head-edge)"
					/>
				))}
				{ADVANCES.map((d) => (
					<path
						className="fm-push"
						d={d}
						key={`push-${d}`}
						markerEnd="url(#fm-head)"
					/>
				))}
				{ADVANCES.map((d) => (
					<path className="fm-march" d={d} key={`march-${d}`} />
				))}
			</g>

			<g className="fm-rose" transform="translate(920 96)">
				<circle r="40" />
				<circle className="fm-rose__ring" r="31" />
				<path
					className="fm-rose__minor"
					d="M0,-22 5,-5 22,0 5,5 0,22 -5,5 -22,0 -5,-5z"
					transform="rotate(45)"
				/>
				<path
					className="fm-rose__dark"
					d="M0,-36 0,0 -7,-7z M36,0 0,0 7,-7z M0,36 0,0 7,7z M-36,0 0,0 -7,7z"
				/>
				<path
					className="fm-rose__light"
					d="M0,-36 0,0 7,-7z M36,0 0,0 7,7z M0,36 0,0 -7,7z M-36,0 0,0 -7,-7z"
				/>
			</g>
		</>
	);
}

/** The paper margin of the sheet, with the grid letters and numbers. */
function FieldMargin() {
	return (
		<g className="fm-margin">
			<path
				className="fm-margin__paper"
				d="M0,0H1000V700H0z M30,30V670H970V30z"
				fillRule="evenodd"
			/>
			<rect height="640" width="940" x="30" y="30" />
			<rect className="fm-margin__edge" height="686" width="986" x="7" y="7" />
			<path d="M125,22V30M250,22V30M375,22V30M500,22V30M625,22V30M750,22V30M875,22V30M125,670V678M250,670V678M375,670V678M500,670V678M625,670V678M750,670V678M875,670V678M22,116H30M22,233H30M22,350H30M22,466H30M22,583H30M970,116H978M970,233H978M970,350H978M970,466H978M970,583H978" />
			{GRID_COLUMNS.map((letter, index) => (
				<text key={letter} x={62.5 + index * 125} y="23.5">
					{letter}
				</text>
			))}
			{GRID_ROWS.map((number, index) => (
				<text key={number} x="18.5" y={78 + index * 116.7}>
					{number}
				</text>
			))}
			<text className="fm-margin__note" x="36" y="688.5">
				BADLANDS SECTOR · SHEET 7 · NOT TO SCALE
			</text>
		</g>
	);
}

export function FieldMap({
	activity,
	chosen,
	onChoose,
	playlists,
	selected,
}: {
	activity: readonly ActivityServer[];
	chosen: PlaylistEntry | null;
	onChoose: (entryId: string) => void;
	playlists: readonly PlaylistState[];
	selected: PlaylistState;
}) {
	const lit = new Map<string, PlaylistEntry>();
	for (const entry of selected.current.entries) {
		if (!lit.has(entry.mapId)) {
			lit.set(entry.mapId, entry);
		}
	}
	const arrivesNext = new Set(
		selected.next.entries.map((entry) => entry.mapId)
	);
	const others = new Map<string, PlaylistId[]>();
	for (const state of playlists) {
		if (state.playlist.id === selected.playlist.id) {
			continue;
		}
		for (const entry of state.current.entries) {
			const list = others.get(entry.mapId) ?? [];
			if (!list.includes(state.playlist.id)) {
				list.push(state.playlist.id);
			}
			others.set(entry.mapId, list);
		}
	}
	const mercs = new Map<string, number>();
	for (const server of activity) {
		mercs.set(
			server.mapId,
			(mercs.get(server.mapId) ?? 0) + Math.max(0, server.players)
		);
	}
	// Known sites first, then any map the schedule names that has no drawn site.
	const points = new Map<string, Point>(Object.entries(SITES));
	let spare = 0;
	for (const mapId of [...lit.keys(), ...others.keys()]) {
		if (!points.has(mapId)) {
			points.set(mapId, SPARE_SITES[spare % SPARE_SITES.length] ?? [500, 350]);
			spare += 1;
		}
	}
	const route = twinePath(
		[...lit.keys()]
			.map((mapId) => points.get(mapId))
			.filter((point): point is Point => Boolean(point))
	);

	return (
		<div className="fm" data-testid="field-map">
			<Image
				alt=""
				className="fm__paint"
				fill
				sizes="(max-width: 1240px) 100vw, (max-width: 2000px) 62vw, 1500px"
				src={FIELD_MAP_IMAGE_URL}
			/>
			<svg
				aria-hidden="true"
				className="fm__art"
				preserveAspectRatio="none"
				viewBox="0 0 1000 700"
			>
				<FieldInk />
				<g className="fm-site">
					{[...points.entries()].map(([mapId, [x, y]]) => (
						<g
							className={lit.has(mapId) ? "is-lit" : ""}
							key={mapId}
							transform={`translate(${x} ${y})`}
						>
							<circle r="8.5" />
							<circle className="fm-site__dot" r="3" />
						</g>
					))}
				</g>
				{route ? (
					<>
						<path
							className="fm-route-shadow"
							d={route}
							transform="translate(2 5)"
						/>
						<path className="fm-route-edge" d={route} />
						<path className="fm-route" d={route} />
					</>
				) : null}
				<FieldMargin />
				<path d="M500,0V700" stroke="rgba(255,255,255,.3)" strokeWidth="2" />
				<path d="M503,0V700" stroke="rgba(60,40,20,.12)" strokeWidth="2" />
				<path d="M0,350H1000" stroke="rgba(255,255,255,.3)" strokeWidth="2" />
				<path d="M0,353H1000" stroke="rgba(60,40,20,.12)" strokeWidth="2" />
				<rect filter="url(#fm-grain)" height="700" opacity=".4" width="1000" />
			</svg>

			<div className="fm__title">
				<span className="rn-coin fm__title-coin">
					<Glyph name={selected.playlist.id} />
				</span>
				<small>Mann Co. field map</small>
				<b>{selected.playlist.label}</b>
				<span>
					{lit.size} site{lit.size === 1 ? "" : "s"} this rotation
				</span>
			</div>

			<div className="fm__sites">
				{[...points.entries()].map(([mapId, point]) => {
					const entry = lit.get(mapId);
					const here = mercs.get(mapId) ?? 0;
					if (entry) {
						const isChosen = chosen?.mapId === mapId;
						return (
							<button
								aria-label={`${siteLabel(mapId, entry)}${here > 0 ? `, ${here} on` : ""}`}
								aria-pressed={isChosen}
								className={`fm-pin ${isChosen ? "is-on" : ""}`}
								data-edge={edgeOf(point)}
								key={mapId}
								onClick={() => onChoose(entry.id)}
								style={place(point)}
								type="button"
							>
								<span className="fm-pin__photo">
									<Image alt="" fill sizes="96px" src={mapHeroImage(mapId)} />
								</span>
								<span className="fm-pin__name">{siteLabel(mapId, entry)}</span>
								{here > 0 ? (
									<span className="rn-tag rn-tag--red fm-pin__live">
										{here} on
									</span>
								) : null}
							</button>
						);
					}
					const present = others.get(mapId) ?? [];
					return (
						<span className="fm-quiet" key={mapId} style={place(point)}>
							<span className="fm-quiet__name">{siteLabel(mapId)}</span>
							{present.length > 0 ? (
								<span className="fm-quiet__coins">
									{present.map((id) => (
										<span className="rn-coin" key={id} title={id}>
											<Glyph name={id} />
										</span>
									))}
								</span>
							) : null}
							{arrivesNext.has(mapId) ? (
								<span className="rn-tag fm-quiet__next">Next</span>
							) : null}
						</span>
					);
				})}
			</div>

			<Image
				alt=""
				className="fm__robot"
				height={520}
				src={ROBOT_IMAGE_URL}
				width={420}
			/>
		</div>
	);
}
