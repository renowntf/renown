"use client";

// The Mann Co. field map: every site a playlist can run on, on a painted
// survey sheet of the Badlands laid out like TF2's own Map of
// Badlands. The chosen playlist's sites this rotation are photos pinned to the
// sheet and joined by a length of twine; the other sites are inked dots with a
// paper label that says which other playlist is there and whether the chosen
// one arrives next. Each site with a mission on now is a button: it filters
// the mission board beside the map to that map, and a second click takes the
// filter off. It never picks a mission. All positions are in map units: the
// sheet is 1000 wide and 700 tall, and the painting in /assets/art/badlands.webp has the same shape.

import type { ActivityServer, PlaylistState } from "@renown/game-data";
import Image from "next/image";

import { clearedBefore } from "../mission-progress";
import { FieldInk, FieldMargin } from "./field-map-ink";
import { labelSpots, type SheetSize } from "./field-map-labels";
import { QuietSite, SitePin, siteLabel } from "./field-map-pins";
import { fieldSites } from "./field-map-sites";
import { Coin, FIELD_MAP_IMAGE_URL, ROBOT_IMAGE_URL } from "./shared";

const SHEET_SIZES: readonly SheetSize[] = ["wide", "phone"];

export function FieldMap({
	activity,
	cleared,
	map,
	onMap,
	playlists,
	selected,
}: {
	activity: readonly ActivityServer[];
	/** Entry ids the signed-in player has cleared this round: their pins get
	 * a tick. One cleared only in an earlier round gets the hollow sepia ring
	 * instead: it is open again. */
	cleared?: ReadonlySet<string>;
	/** The map the board is filtered by, or null. */
	map: string | null;
	/** A click on a site: filters by its map, or takes the filter off. */
	onMap: (mapId: string) => void;
	playlists: readonly PlaylistState[];
	selected: PlaylistState;
}) {
	const earlier = cleared ? clearedBefore(cleared) : new Set<string>();
	const { arrivesNext, lit, mercs, others, points, route } = fieldSites(
		activity,
		playlists,
		selected
	);
	const spots = labelSpots(
		[...points.entries()].map(([id, at]) => ({
			at,
			coins: others.get(id)?.length ?? 0,
			id,
			lit: lit.has(id),
			name: siteLabel(id, lit.get(id)),
			next: arrivesNext.has(id),
		})),
		selected.playlist.label
	);

	return (
		<div className="fm" data-testid="field-map">
			<Image
				alt=""
				className="fm__paint"
				fill
				sizes="(max-width: 1199px) 100vw, 70vw"
				src={FIELD_MAP_IMAGE_URL}
			/>
			<svg
				aria-hidden="true"
				className="fm__art"
				preserveAspectRatio="none"
				viewBox="0 0 1000 700"
			>
				<FieldInk />
				{SHEET_SIZES.map((size) => (
					<g className={`fm-leads fm-leads--${size}`} key={size}>
						{[...points.entries()].map(([mapId, [x, y]]) => {
							const spot = spots.get(mapId)?.[size];
							return spot?.led ? (
								<path d={`M${x},${y}L${spot.x},${spot.y}`} key={mapId} />
							) : null;
						})}
					</g>
				))}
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
				<Coin className="fm__title-coin" glyph={selected.playlist.id} />
				<b>{selected.playlist.label}</b>
			</div>

			<div className="fm__sites">
				{[...spots.entries()].map(([mapId, spot]) => {
					const entry = lit.get(mapId);
					const here = mercs.get(mapId) ?? 0;
					return entry ? (
						<SitePin
							cleared={cleared}
							earlier={earlier}
							entry={entry}
							here={here}
							isOn={map === mapId}
							key={mapId}
							mapId={mapId}
							onMap={onMap}
							spot={spot}
						/>
					) : (
						<QuietSite
							arrivesNext={arrivesNext.has(mapId)}
							here={here}
							isOn={map === mapId}
							key={mapId}
							mapId={mapId}
							onMap={onMap}
							present={others.get(mapId) ?? []}
							spot={spot}
						/>
					);
				})}
			</div>

			<Image
				alt=""
				className="fm__robot"
				height={887}
				src={ROBOT_IMAGE_URL}
				width={605}
			/>
		</div>
	);
}
