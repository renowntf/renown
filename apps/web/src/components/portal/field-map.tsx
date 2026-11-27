"use client";

// The Mann Co. field map: every site a playlist can run on. The chosen
// playlist's sites this rotation are photo pins joined by a dotted route;
// the other sites are quiet dots that say which other playlist is there and
// whether the chosen one arrives next. All positions are in map units: the
// drawing is 1000 wide and 700 tall.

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
import { Glyph, ROBOT_IMAGE_URL } from "./shared";

type Point = readonly [number, number];

const SITES: Readonly<Record<string, Point>> = {
	cp_badlands: [300, 218],
	cp_foundry: [682, 204],
	ctf_2fort: [420, 640],
	koth_viaduct: [730, 352],
	mvm_bigrock: [540, 378],
	mvm_coaltown: [118, 236],
	mvm_decoy: [170, 376],
	mvm_doublecross: [656, 502],
	mvm_ghost_town: [112, 514],
	mvm_goldshade: [298, 500],
	mvm_hideout: [478, 522],
	mvm_mannhattan: [866, 170],
	mvm_mannworks: [492, 226],
	mvm_rottenburg: [212, 634],
	mvm_steeltrap: [900, 304],
	pl_upward: [352, 354],
};

/** Room for maps added later that have no drawn site yet. */
const SPARE_SITES: readonly Point[] = [
	[600, 632],
	[640, 108],
	[52, 372],
	[500, 96],
];

function place([x, y]: Point): CSSProperties {
	return { "--x": `${x / 10}%`, "--y": `${y / 7}%` } as CSSProperties;
}

function siteLabel(mapId: string, entry?: PlaylistEntry): string {
	return findMapById(mapId)?.label ?? entry?.mapLabel ?? mapId;
}

/** The painted map. It never changes, so it holds no data. */
function FieldArt() {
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
				<pattern
					height="9"
					id="fm-hatch"
					patternTransform="rotate(35)"
					patternUnits="userSpaceOnUse"
					width="9"
				>
					<rect fill="rgba(124,62,28,.2)" height="9" width="3" />
				</pattern>
				<pattern
					height="11"
					id="fm-dots"
					patternUnits="userSpaceOnUse"
					width="11"
				>
					<circle cx="2" cy="2" fill="rgba(126,92,40,.2)" r="1.3" />
				</pattern>
				<marker
					id="fm-head"
					markerHeight="2.3"
					markerWidth="2.3"
					orient="auto"
					refX="3"
					refY="5"
					viewBox="0 0 10 10"
				>
					<path d="M0 0 10 5 0 10z" fill="#b8383b" />
				</marker>
				<path
					d="M405,-10 C380,110 455,230 440,350 S370,470 388,520 S300,640 322,710"
					id="fm-river"
				/>
				<polygon id="fm-m1" points="40,286 120,266 236,280 262,318 190,344 70,336" />
				<polygon id="fm-m2" points="560,258 650,240 716,262 700,304 610,316 548,296" />
				<polygon id="fm-m3" points="196,410 280,392 330,420 310,462 226,470 184,444" />
				<polygon id="fm-m4" points="548,560 640,544 706,566 690,618 600,634 540,606" />
				<polygon id="fm-m5" points="776,214 860,204 930,226 918,262 826,270 770,248" />
				<polygon id="fm-m6" points="566,96 640,82 700,100 690,134 610,144 560,124" />
				<g id="fm-tree">
					<path d="M0,-16 9,2 -9,2z" fill="#5f7436" />
					<path d="M0,-8 11,10 -11,10z" fill="#4c6030" />
					<rect fill="#5a4024" height="5" width="3" x="-1.5" y="10" />
				</g>
			</defs>

			<rect fill="#ecdcae" height="700" width="1000" />
			<path
				d="M0,430 C140,380 260,480 420,610 S760,700 1000,560 V700 H0z"
				fill="#e2c88a"
			/>
			<path d="M560,0 C640,70 820,50 1000,240 V0z" fill="#e4cd94" />
			<rect fill="url(#fm-dots)" height="700" width="1000" />

			<g stroke="rgba(70,48,22,.11)" strokeWidth="1.5">
				<path d="M125,0V700M250,0V700M375,0V700M500,0V700M625,0V700M750,0V700M875,0V700" />
				<path d="M0,116H1000M0,233H1000M0,350H1000M0,466H1000M0,583H1000" />
			</g>

			<g fill="none" stroke="#c6a763" strokeWidth="2">
				<path d="M30,150 C110,128 200,150 290,140" />
				<path d="M560,440 C640,420 760,440 860,400" />
				<path d="M570,462 C650,444 770,464 880,426" />
				<path d="M40,580 C100,560 150,574 190,560" />
				<path d="M740,110 C800,96 850,112 900,96" />
			</g>

			<use
				fill="none"
				href="#fm-river"
				stroke="#2f6f8a"
				strokeLinecap="round"
				strokeWidth="24"
			/>
			<use
				fill="none"
				href="#fm-river"
				stroke="#6fb3c8"
				strokeLinecap="round"
				strokeWidth="15"
			/>
			<use
				className="fm-flow"
				fill="none"
				href="#fm-river"
				stroke="#e6f4f2"
				strokeDasharray="16 26"
				strokeOpacity=".75"
				strokeWidth="2.5"
			/>

			{["fm-m1", "fm-m2", "fm-m3", "fm-m4", "fm-m5", "fm-m6"].map((id) => (
				<g className="fm-mesa" key={id}>
					<use
						fill="#8f4a22"
						href={`#${id}`}
						stroke="#8f4a22"
						transform="translate(0 12)"
					/>
					<use fill="#d98b49" href={`#${id}`} stroke="#d98b49" />
					<use fill="url(#fm-hatch)" href={`#${id}`} stroke="none" />
				</g>
			))}

			<use href="#fm-tree" x="436" y="150" />
			<use href="#fm-tree" x="458" y="170" />
			<use href="#fm-tree" x="540" y="160" />
			<use href="#fm-tree" x="562" y="182" />
			<use href="#fm-tree" x="606" y="388" />
			<use href="#fm-tree" x="628" y="410" />
			<use href="#fm-tree" x="246" y="560" />
			<use href="#fm-tree" x="268" y="582" />
			<use href="#fm-tree" x="156" y="590" />
			<use href="#fm-tree" x="806" y="130" />
			<use href="#fm-tree" x="828" y="150" />
			<use href="#fm-tree" x="474" y="590" />

			<g fill="none">
				<path
					className="fm-rail"
					d="M-10,262 C40,250 80,240 118,236 S240,224 300,218 S430,232 492,226 S620,196 682,204 S800,160 866,170 L1010,150"
				/>
				<path
					className="fm-rail"
					d="M492,226 C520,290 530,330 540,378 S500,470 478,522 S440,600 420,640"
				/>
				<path
					className="fm-rail"
					d="M118,236 C130,290 150,330 170,376 S130,470 112,514 S170,600 212,634"
				/>
				<path
					className="fm-tie"
					d="M-10,262 C40,250 80,240 118,236 S240,224 300,218 S430,232 492,226 S620,196 682,204 S800,160 866,170 L1010,150"
				/>
				<path
					className="fm-tie"
					d="M492,226 C520,290 530,330 540,378 S500,470 478,522 S440,600 420,640"
				/>
				<path
					className="fm-tie"
					d="M118,236 C130,290 150,330 170,376 S130,470 112,514 S170,600 212,634"
				/>
			</g>

			<g fill="none">
				<path
					className="fm-push"
					d="M822,520 C786,478 770,440 760,402"
					markerEnd="url(#fm-head)"
				/>
				<path
					className="fm-push"
					d="M806,662 C716,700 600,664 520,582"
					markerEnd="url(#fm-head)"
				/>
				<path className="fm-march" d="M822,520 C786,478 770,440 760,402" />
				<path className="fm-march" d="M806,662 C716,700 600,664 520,582" />
			</g>

			<text className="fm-small" x="560" y="676">
				BADLANDS SECTOR · NOT TO SCALE
			</text>
		</>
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
	const route = [...lit.keys()]
		.map((mapId) => points.get(mapId))
		.filter((point): point is Point => Boolean(point))
		.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x},${y}`)
		.join(" ");

	return (
		<div className="fm" data-testid="field-map">
			<svg
				aria-hidden="true"
				className="fm__art"
				preserveAspectRatio="none"
				viewBox="0 0 1000 700"
			>
				<FieldArt />
				{route ? <path className="fm-route" d={route} /> : null}
				<g className="fm-site">
					{[...points.entries()].map(([mapId, [x, y]]) => (
						<circle
							className={lit.has(mapId) ? "is-lit" : ""}
							cx={x}
							cy={y}
							key={mapId}
							r="8"
						/>
					))}
				</g>
				<path d="M500,0V700" stroke="rgba(255,255,255,.4)" strokeWidth="2" />
				<path d="M503,0V700" stroke="rgba(60,40,20,.12)" strokeWidth="2" />
				<path d="M0,350H1000" stroke="rgba(255,255,255,.4)" strokeWidth="2" />
				<path d="M0,353H1000" stroke="rgba(60,40,20,.12)" strokeWidth="2" />
				<rect
					fill="none"
					height="682"
					stroke="#2a2725"
					strokeWidth="2.5"
					width="982"
					x="9"
					y="9"
				/>
				<rect
					fill="none"
					height="670"
					stroke="#2a2725"
					strokeWidth="1"
					width="970"
					x="15"
					y="15"
				/>
				<rect
					filter="url(#fm-grain)"
					height="700"
					opacity=".55"
					width="1000"
				/>
			</svg>

			<div className="fm__title">
				<b>Mann Co. field map</b>
				<span>
					{selected.playlist.label}: {lit.size} site
					{lit.size === 1 ? "" : "s"} this rotation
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
								aria-pressed={isChosen}
								className={`fm-pin ${isChosen ? "is-on" : ""}`}
								key={mapId}
								onClick={() => onChoose(entry.id)}
								style={place(point)}
								type="button"
							>
								<span className="fm-pin__photo">
									<Image
										alt=""
										fill
										sizes="96px"
										src={mapHeroImage(mapId)}
									/>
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
