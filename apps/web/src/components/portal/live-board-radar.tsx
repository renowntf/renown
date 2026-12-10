// The live board's radar: the match's map seen from above (drawn ahead of
// time by scripts/map-radar.ts from the map itself) with a numbered marker
// per merc where the game server last saw them. The numbers match the key
// beside the map, so a phone, with no hover, still tells who is who. A map
// without a drawing shows no radar at all.

import type {
	LiveMatch,
	LiveMatchPlayer,
	LiveRadar,
	TfClassId,
} from "@renown/game-data";
import { findMapById, levelClassLabel } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { RADAR_MAPS, type RadarMap } from "./live-radar-maps.generated";
import { CLASS_ICON_URLS, Rule } from "./shared";

export interface RadarMarker {
	alive: boolean;
	classId: TfClassId | null;
	id: string;
	isYou: boolean;
	label: string;
	/** From the picture's left and top edges, in percent. */
	left: number;
	/** 1 and up, the same in the key. */
	number: number;
	top: number;
	/** Degrees counterclockwise from east, as the game reports it. */
	yaw: number;
}

function percent(value: number): number {
	return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

/** The radar's mercs in squad order, placed on the map's picture. */
export function radarMarkers(
	radar: LiveRadar,
	map: RadarMap,
	players: readonly LiveMatchPlayer[]
): RadarMarker[] {
	const order = new Map(players.map((player, index) => [player.id, index]));
	const mercs = [...radar.players].sort(
		(a, b) =>
			(order.get(a.id) ?? players.length) - (order.get(b.id) ?? players.length)
	);
	return mercs.map((merc, index) => {
		const player = players.find((row) => row.id === merc.id);
		const classId = merc.classId ?? player?.classId ?? null;
		return {
			alive: merc.alive,
			classId,
			id: merc.id,
			isYou: player?.isYou === true,
			label:
				player?.displayName ?? (classId ? levelClassLabel(classId) : "Merc"),
			left: percent(((merc.x - map.x0) / map.cell / map.width) * 100),
			number: index + 1,
			top: percent(((map.y0 - merc.y) / map.cell / map.height) * 100),
			yaw: Math.round(merc.yaw),
		};
	});
}

export function RadarBoard({
	match,
	radar,
}: {
	match: LiveMatch;
	radar: LiveRadar | null;
}) {
	const map = RADAR_MAPS[match.mapId];
	if (!map) {
		return null;
	}
	const shown = radar?.mapId === match.mapId ? radar : null;
	const markers = shown ? radarMarkers(shown, map, match.players) : [];
	const label = findMapById(match.mapId)?.label ?? match.mapId;
	const up = markers.filter((marker) => marker.alive).length;
	return (
		<section
			aria-label="Radar"
			className="lv-radar"
			data-testid="live-radar"
			style={{ "--lv-radar-ratio": map.width / map.height } as CSSProperties}
		>
			<Rule note={shown ? `${up} of ${markers.length} up` : null}>Radar</Rule>
			<div className="lv-radar__body">
				<div className="lv-radar__frame">
					<div className="lv-radar__plot">
						<Image
							alt={`${label} seen from above`}
							height={map.height}
							sizes="(max-width: 760px) 100vw, 900px"
							src={`/assets/maps/radar/${match.mapId}.png`}
							width={map.width}
						/>
						{markers.map((marker) => (
							<span
								aria-hidden="true"
								className={`lv-dot ${marker.isYou ? "is-you" : ""} ${marker.alive ? "" : "is-down"}`}
								key={marker.id}
								style={
									{
										"--lv-yaw": `${-marker.yaw}deg`,
										left: `${marker.left}%`,
										top: `${marker.top}%`,
									} as CSSProperties
								}
								title={marker.label}
							>
								{marker.alive ? <i className="lv-dot__aim" /> : null}
								<b>{marker.number}</b>
							</span>
						))}
					</div>
					{shown ? null : (
						<p className="lv-radar__wait" role="status">
							Waiting for positions from the server
						</p>
					)}
				</div>
				{markers.length > 0 ? (
					<ol aria-label="Who is where" className="lv-radar__key">
						{markers.map((marker) => (
							<li
								className={`${marker.isYou ? "is-you" : ""} ${marker.alive ? "" : "is-down"}`}
								key={marker.id}
							>
								<b>{marker.number}</b>
								{marker.classId ? (
									<Image
										alt=""
										height={36}
										src={CLASS_ICON_URLS[marker.classId] ?? ""}
										width={48}
									/>
								) : null}
								<span>
									{marker.label}
									{marker.isYou ? <small>You</small> : null}
								</span>
								{marker.alive ? null : <em>Down</em>}
							</li>
						))}
					</ol>
				) : null}
			</div>
		</section>
	);
}
