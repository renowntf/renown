// The live board's radar: the match's map seen from above (drawn ahead of
// time by scripts/map-radar.ts from the map itself) with a marker per merc
// where the game server last saw them: the class's scoreboard icon and a
// number. The numbers match the key beside the map, so a phone, with no
// hover, still tells who is who. In Mann vs. Machine it also draws the
// robots, each with its own wave icon (live-radar-icons.ts; giants bigger),
// each Tank with a ring for its health, the bomb (on its carrier or where it
// lies) and the hatch. A map without a drawing shows no radar at all. "Big
// map" lays the same radar over the whole window (styles/live/radar-big.css);
// Esc or the same button puts it back.

import type {
	LiveMatch,
	LiveMatchPlayer,
	LiveRadar,
	TfClassId,
} from "@renown/game-data";
import {
	cleanPlayerName,
	findMapById,
	levelClassLabel,
} from "@renown/game-data";
import Image from "next/image";
import { type CSSProperties, useCallback, useEffect, useState } from "react";

import { OVERVIEW_MAPS } from "./live-overview-maps.generated";
import { radarRobotIcon } from "./live-radar-icons";
import { RADAR_MAPS, type RadarMap } from "./live-radar-maps.generated";
import { PinFace, RadarIcon } from "./live-radar-pin";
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

/** A spot on the picture, in percent from its left and top edges. */
interface RadarSpotPercent {
	left: number;
	top: number;
}

export interface RadarRobotMarker extends RadarSpotPercent {
	/** Carries the bomb. */
	bomb: boolean;
	classId: TfClassId | null;
	giant: boolean;
	/** The wave icon it wears (a file of /assets/renown/robots), if any. */
	icon: string | null;
	id: string;
	label: string;
	yaw: number;
}

export interface RadarTankMarker extends RadarSpotPercent {
	/** From 0 to 1. */
	health: number;
	id: string;
}

export interface RadarExtras {
	/** The bomb when it lies on the ground (a carried bomb rides its robot). */
	bomb: RadarSpotPercent | null;
	/** The bomb is carried, by a robot or a merc. */
	bombCarried: boolean;
	hatch: RadarSpotPercent | null;
	robots: RadarRobotMarker[];
	tanks: RadarTankMarker[];
}

function percent(value: number): number {
	return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

function place(map: RadarMap, x: number, y: number): RadarSpotPercent {
	return {
		left: percent(((x - map.x0) / map.cell / map.width) * 100),
		top: percent(((map.y0 - y) / map.cell / map.height) * 100),
	};
}

/** Mercs closer than this (a share of the picture's height) would hide
 * each other's markers. */
const CROWD = 0.045;

/**
 * Mercs standing on one spot, fanned out in a small ring around it so each
 * number stays readable. The offsets are in CSS pixels, so the ring keeps its
 * size on any screen; a lone merc keeps 0, 0.
 */
export function spreadMarkers<T extends RadarSpotPercent>(
	spots: readonly T[],
	map: Pick<RadarMap, "height" | "width">
): (T & { dx: number; dy: number })[] {
	const wide = map.width / map.height;
	const groups: number[][] = [];
	spots.forEach((spot, index) => {
		const group = groups.find((members) => {
			const first = spots[members[0] ?? 0];
			if (!first) {
				return false;
			}
			const across = ((spot.left - first.left) / 100) * wide;
			const down = (spot.top - first.top) / 100;
			return Math.hypot(across, down) < CROWD;
		});
		if (group) {
			group.push(index);
		} else {
			groups.push([index]);
		}
	});
	const offsets = spots.map(() => ({ dx: 0, dy: 0 }));
	for (const members of groups) {
		if (members.length < 2) {
			continue;
		}
		const ring = members.length === 2 ? 15 : 9 + members.length * 5;
		members.forEach((member, seat) => {
			const turn = -Math.PI / 2 + (seat * 2 * Math.PI) / members.length;
			offsets[member] = {
				dx: Math.round(Math.cos(turn) * ring),
				dy: Math.round(Math.sin(turn) * ring),
			};
		});
	}
	return spots.map((spot, index) => ({
		...spot,
		...(offsets[index] ?? { dx: 0, dy: 0 }),
	}));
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
				(player ? cleanPlayerName(player.displayName) : "") ||
				(classId ? levelClassLabel(classId) : "Merc"),
			number: index + 1,
			...place(map, merc.x, merc.y),
			yaw: Math.round(merc.yaw),
		};
	});
}

/** The robots, Tanks, bomb and hatch of a Mann vs. Machine radar. */
export function radarExtras(radar: LiveRadar, map: RadarMap): RadarExtras {
	const carrier = radar.bomb?.carrierId ?? null;
	const robots = (radar.robots ?? []).map(
		(robot): RadarRobotMarker => ({
			bomb: carrier !== null && robot.id === carrier,
			classId: robot.classId,
			giant: robot.giant,
			icon: radarRobotIcon(robot.icon, robot.classId, robot.giant),
			id: robot.id,
			label: `${robot.giant ? "Giant " : ""}${
				robot.classId ? levelClassLabel(robot.classId) : "Robot"
			}${carrier !== null && robot.id === carrier ? ", carrying the bomb" : ""}`,
			...place(map, robot.x, robot.y),
			yaw: Math.round(robot.yaw),
		})
	);
	const carried =
		carrier !== null &&
		(robots.some((robot) => robot.bomb) ||
			radar.players.some((merc) => merc.id === carrier));
	return {
		bomb:
			radar.bomb && !carried ? place(map, radar.bomb.x, radar.bomb.y) : null,
		bombCarried: carried,
		hatch: radar.hatch ? place(map, radar.hatch.x, radar.hatch.y) : null,
		robots,
		tanks: (radar.tanks ?? []).map((tank) => ({
			health: Math.min(1, Math.max(0, tank.health)),
			id: tank.id,
			...place(map, tank.x, tank.y),
		})),
	};
}

function spotStyle(spot: RadarSpotPercent, extra?: object): CSSProperties {
	return {
		left: `${spot.left}%`,
		top: `${spot.top}%`,
		...extra,
	} as CSSProperties;
}

/** What the radar's head says: who is up, and what the robots field. */
function radarNote(
	markers: readonly RadarMarker[],
	extras: RadarExtras | null
): string {
	const up = markers.filter((marker) => marker.alive).length;
	const parts = [`${up} of ${markers.length} up`];
	if (extras && extras.robots.length > 0) {
		const giants = extras.robots.filter((robot) => robot.giant).length;
		parts.push(
			`${extras.robots.length} ${extras.robots.length === 1 ? "robot" : "robots"}${
				giants > 0 ? ` (${giants} giant${giants === 1 ? "" : "s"})` : ""
			}`
		);
	}
	if (extras && extras.tanks.length > 0) {
		parts.push(
			`${extras.tanks.length} ${extras.tanks.length === 1 ? "tank" : "tanks"}`
		);
	}
	return parts.join(", ");
}

export function RadarBoard({
	delayNote,
	match,
	radar,
}: {
	/** The public page: how far behind the game the radar runs. */
	delayNote?: string;
	match: LiveMatch;
	radar: LiveRadar | null;
}) {
	const [big, setBig] = useState(false);
	const toggleBig = useCallback(() => setBig((open) => !open), []);
	useEffect(() => {
		if (!big) {
			return;
		}
		const root = document.documentElement;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setBig(false);
			}
		};
		root.classList.add("lv-radar-open");
		document.addEventListener("keydown", onKey);
		return () => {
			root.classList.remove("lv-radar-open");
			document.removeEventListener("keydown", onKey);
		};
	}, [big]);
	const map = RADAR_MAPS[match.mapId];
	const overview = OVERVIEW_MAPS[match.mapId];
	if (!map) {
		return null;
	}
	const shown = radar?.mapId === match.mapId ? radar : null;
	const markers = shown ? radarMarkers(shown, map, match.players) : [];
	const pins = spreadMarkers(markers, map);
	const extras = shown ? radarExtras(shown, map) : null;
	const label = findMapById(match.mapId)?.label ?? match.mapId;
	const carrier = shown?.bomb?.carrierId ?? null;
	return (
		<section
			aria-label="Radar"
			className={`lv-radar ${big ? "is-big" : ""}`}
			data-testid="live-radar"
			style={{ "--lv-radar-ratio": map.width / map.height } as CSSProperties}
		>
			<Rule note={shown ? radarNote(markers, extras) : null}>Radar</Rule>
			{delayNote ? (
				<p className="lv-radar__delay" data-testid="live-radar-delay">
					{delayNote}
				</p>
			) : null}
			<div className="lv-radar__body">
				<div className="lv-radar__frame">
					<button
						aria-pressed={big}
						className="lv-radar__grow"
						data-testid="live-radar-grow"
						onClick={toggleBig}
						type="button"
					>
						<svg aria-hidden="true" viewBox="0 0 20 20">
							<path
								d={
									big
										? "M8 2v6H2M12 2v6h6M8 18v-6H2M12 18v-6h6"
										: "M2 8V2h6M18 8V2h-6M2 12v6h6M18 12v6h-6"
								}
							/>
						</svg>
						{big ? "Close" : "Big map"}
					</button>
					<div className="lv-radar__plot">
						{/* The textured overview (scripts/map-overview.ts) when the
						    map has one, else the shaded radar; both cover the same
						    patch, so the markers land alike. */}
						<Image
							alt={`${label} seen from above`}
							height={overview?.height ?? map.height}
							sizes={big ? "100vw" : "(max-width: 760px) 100vw, 900px"}
							src={
								overview
									? `/assets/maps/overview/${match.mapId}.webp`
									: `/assets/maps/radar/${match.mapId}.png`
							}
							width={overview?.width ?? map.width}
						/>
						{extras?.hatch ? (
							<span
								aria-label="Bomb hatch"
								className="lv-hatch"
								data-testid="radar-hatch"
								role="img"
								style={spotStyle(extras.hatch)}
								title="Bomb hatch"
							/>
						) : null}
						{extras?.tanks.map((tank) => (
							<span
								aria-label={`Tank, ${Math.round(tank.health * 100)}% health`}
								className="lv-tank"
								data-testid="radar-tank"
								key={tank.id}
								role="img"
								style={spotStyle(tank, { "--lv-hp": tank.health })}
								title={`Tank, ${Math.round(tank.health * 100)}% health`}
							>
								<RadarIcon icon="tank" />
							</span>
						))}
						{extras?.robots.map((robot) => (
							<span
								aria-hidden="true"
								className={`lv-bot ${robot.giant ? "is-giant" : ""} ${robot.bomb ? "has-bomb" : ""}`}
								data-testid="radar-robot"
								key={robot.id}
								style={spotStyle(robot, { "--lv-yaw": `${-robot.yaw}deg` })}
								title={robot.label}
							>
								{robot.icon ? <RadarIcon icon={robot.icon} /> : null}
							</span>
						))}
						{extras?.bomb ? (
							<span
								aria-label="The bomb, on the ground"
								className="lv-bomb"
								data-testid="radar-bomb"
								role="img"
								style={spotStyle(extras.bomb)}
								title="The bomb, on the ground"
							/>
						) : null}
						{pins.map((marker) => (
							<span
								aria-hidden="true"
								className={`lv-pin ${marker.isYou ? "is-you" : ""} ${marker.alive ? "" : "is-down"} ${carrier === marker.id ? "has-bomb" : ""}`}
								key={marker.id}
								style={spotStyle(marker, {
									"--lv-dx": `${marker.dx}px`,
									"--lv-dy": `${marker.dy}px`,
									"--lv-yaw": `${-marker.yaw}deg`,
								})}
								title={marker.label}
							>
								{marker.alive ? <i className="lv-pin__aim" /> : null}
								<PinFace marker={marker} />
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
					<div className="lv-radar__side">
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
									{carrier === marker.id ? <em>Bomb</em> : null}
									{marker.alive ? null : <em>Down</em>}
								</li>
							))}
						</ol>
						{extras &&
						(extras.robots.length > 0 ||
							extras.tanks.length > 0 ||
							extras.hatch) ? (
							<ul aria-label="On the map" className="lv-radar__legend">
								{extras.robots.length > 0 ? (
									<li>
										<i className="lv-bot" />
										Robot
									</li>
								) : null}
								{extras.robots.some((robot) => robot.giant) ? (
									<li>
										<i className="lv-bot is-giant" />
										Giant
									</li>
								) : null}
								{extras.tanks.length > 0 ? (
									<li>
										<i
											className="lv-tank"
											style={{ "--lv-hp": 1 } as CSSProperties}
										/>
										Tank and its health
									</li>
								) : null}
								{extras.bomb || extras.bombCarried ? (
									<li>
										<i className="lv-bomb" />
										{extras.bombCarried ? "Bomb carrier" : "Bomb"}
									</li>
								) : null}
								{extras.hatch ? (
									<li>
										<i className="lv-hatch" />
										Hatch
									</li>
								) : null}
							</ul>
						) : null}
					</div>
				) : null}
			</div>
		</section>
	);
}
