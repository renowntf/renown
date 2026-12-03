// Everything inked or printed on the field map's sheet over the painting:
// grid, river, rails, pipeline, place names, the robots' push, the compass
// rose and the paper margin. None of it changes, so it holds no data.

import {
	ADVANCES,
	BRIDGES,
	LANDMARKS,
	PIPE_PATHS,
	RAIL_PATHS,
	RIVER_PATH,
} from "./field-map-sheet";

const GRID_COLUMNS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
const GRID_ROWS = ["1", "2", "3", "4", "5", "6"] as const;

/** A line drawn as stacked strokes: every path in the first layer, then
 * every path in the next, so a bed sits under all the rails. */
function Strokes({
	layers,
	paths,
}: {
	layers: readonly { className: string; markerEnd?: string }[];
	paths: readonly string[];
}) {
	return layers.flatMap(({ className, markerEnd }) =>
		paths.map((d) => (
			<path
				className={className}
				d={d}
				key={`${className}-${d}`}
				markerEnd={markerEnd}
			/>
		))
	);
}

const RAIL_LAYERS = [
	{ className: "fm-rail-bed" },
	{ className: "fm-rail" },
	{ className: "fm-tie" },
] as const;

const PIPE_LAYERS = [
	{ className: "fm-pipe-bed" },
	{ className: "fm-pipe" },
	{ className: "fm-pipe-core" },
	{ className: "fm-pipe-joint" },
] as const;

const PUSH_LAYERS = [
	{ className: "fm-push-edge", markerEnd: "url(#fm-head-edge)" },
	{ className: "fm-push", markerEnd: "url(#fm-head)" },
	{ className: "fm-march" },
] as const;

/** The grain filter and the arrow heads of the robots' push. */
function InkDefs() {
	return (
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
	);
}

/** The place names of the Map of Badlands, inked on the sheet. */
function PlaceNames() {
	return (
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
	);
}

export function FieldInk() {
	return (
		<>
			<InkDefs />

			<g className="fm-grid">
				<path d="M125,30V670M250,30V670M375,30V670M500,30V670M625,30V670M750,30V670M875,30V670" />
				<path d="M30,116H970M30,233H970M30,350H970M30,466H970M30,583H970" />
			</g>

			<path className="fm-flow" d={RIVER_PATH} />

			<g fill="none">
				<Strokes layers={RAIL_LAYERS} paths={RAIL_PATHS} />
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
				<Strokes layers={PIPE_LAYERS} paths={PIPE_PATHS} />
				<path
					d="M594,333 C628,313 660,292 708,250"
					id="fm-pipe-label"
					stroke="none"
				/>
			</g>

			<PlaceNames />

			<g fill="none">
				<Strokes layers={PUSH_LAYERS} paths={ADVANCES} />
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
export function FieldMargin() {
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
