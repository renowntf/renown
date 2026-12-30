// The live board's radar: the match's map seen from above (drawn ahead of
// time by scripts/map-radar.ts from the map itself) with a marker per merc
// where the game server last saw them. A person wears their Steam picture
// with their class on its corner, a bot only its class, each in a ring of
// its team's colour (live-radar-pin.tsx). In Mann vs. Machine it also draws
// the robots, each with its own wave icon (live-radar-icons.ts; giants
// bigger), each Tank with a ring for its health, the bomb (on its carrier or
// where it lies) and the hatch. When the mode has another objective (Attack
// on Teufort's payload cart and checkpoints, the Escort's Civilian, the
// Raid's point, the extraction Teleporter) it draws that instead
// (live-radar-objective-layer.tsx). Every merc, robot and Tank is a button: a
// click opens a card inside the map with its health and numbers
// (live-radar-card.tsx), and the key beside the map (live-radar-side.tsx)
// picks the same mercs. A
// map without a drawing shows no radar at all. "Big map" lays the same radar
// over the whole window (styles/live/radar-big.css); Esc closes the card,
// then the big map.

import type { LiveMatch, LiveRadar } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import Image from "next/image";
import {
	type CSSProperties,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

import { OVERVIEW_MAPS } from "./live-overview-maps.generated";
import { RadarCard } from "./live-radar-card";
import { takesEscape } from "./live-radar-keys";
import { RADAR_MAPS } from "./live-radar-maps.generated";
import {
	findRadarPick,
	healthWords,
	pickSpot,
	type RadarPickKey,
	type RadarSpotPercent,
	radarExtras,
	radarMarkers,
	radarNote,
	robotLook,
	spreadMarkers,
} from "./live-radar-markers";
import { RadarObjectiveLayer } from "./live-radar-objective-layer";
import { MercFace, RobotIcon, TankFace } from "./live-radar-pin";
import { RadarSide } from "./live-radar-side";
import { teamRows } from "./live-team";
import { Rule } from "./shared";

// Room for the big map, which is as tall as the window. The same for both
// looks: a browser drops the picture at once when `sizes` changes, and the map
// stays empty until the other size is there.
const MAP_SIZES = "(max-width: 760px) 100vw, min(100vw, 100vh)";

function spotStyle(spot: RadarSpotPercent, extra?: object): CSSProperties {
	return {
		left: `${spot.left}%`,
		top: `${spot.top}%`,
		...extra,
	} as CSSProperties;
}

/** Whether the map has a drawing: without one the board shows no map. */
export function hasRadarMap(mapId: string): boolean {
	return RADAR_MAPS[mapId] !== undefined;
}

export function RadarBoard({
	match,
	radar,
}: {
	match: LiveMatch;
	radar: LiveRadar | null;
}) {
	const [big, setBig] = useState(false);
	const [pickKey, setPickKey] = useState<RadarPickKey | null>(null);
	const toggleBig = useCallback(() => setBig((open) => !open), []);
	const board = useRef<HTMLElement>(null);
	const closeCard = useCallback(() => {
		// The card takes its Close button with it: a keyboard goes back to the
		// marker it came from.
		const root = board.current;
		if (root?.querySelector(".lv-card")?.contains(document.activeElement)) {
			root
				.querySelector<HTMLElement>(".lv-radar__plot .is-picked")
				?.focus({ preventScroll: true });
		}
		setPickKey(null);
	}, []);
	const choose = useCallback(
		(kind: RadarPickKey["kind"], id: string, look = "") =>
			setPickKey((now) =>
				now && now.kind === kind && now.id === id ? null : { id, kind, look }
			),
		[]
	);
	const pickMerc = useCallback((id: string) => choose("merc", id), [choose]);
	const map = RADAR_MAPS[match.mapId];
	const shown = map && radar?.mapId === match.mapId ? radar : null;
	const markers = shown && map ? radarMarkers(shown, map, match.players) : [];
	const rows = teamRows(match.players, markers);
	const extras =
		shown && map ? radarExtras(shown, map, match.missionTitle) : null;
	const carrier = shown?.bomb?.carrierId ?? null;
	const pick = findRadarPick(pickKey, markers, extras, carrier);
	const open = pick !== null;
	useEffect(() => {
		if (!big) {
			return;
		}
		const root = document.documentElement;
		root.classList.add("lv-radar-open");
		return () => root.classList.remove("lv-radar-open");
	}, [big]);
	// Esc closes the card first, then the big map.
	useEffect(() => {
		if (!(big || open)) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			if (
				!takesEscape(event, document.querySelector("dialog[open]") !== null)
			) {
				return;
			}
			if (open) {
				closeCard();
			} else {
				setBig(false);
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [big, closeCard, open]);
	// The picked marker left the map: forget it, so the next robot to take
	// its game ID does not open a card nobody asked for.
	useEffect(() => {
		if (pickKey && !open) {
			setPickKey(null);
		}
	}, [pickKey, open]);
	if (!map) {
		return null;
	}
	const overview = OVERVIEW_MAPS[match.mapId];
	const pins = spreadMarkers(markers, map);
	const label = findMapById(match.mapId)?.label ?? match.mapId;
	const picked = (kind: RadarPickKey["kind"], id: string) =>
		open && pickKey?.kind === kind && pickKey.id === id;
	const words = extras?.objective.words;
	// Mann vs. Machine keeps its own words; Attack on Teufort uses the map's.
	const hatchName = words && words.drop !== "Hatch" ? words.drop : "Bomb hatch";
	const groundName = `The ${(words?.carried ?? "Bomb").toLowerCase()}, on the ground`;
	return (
		<section
			aria-label="Radar"
			className={`lv-radar ${big ? "is-big" : ""}`}
			data-testid="live-radar"
			ref={board}
			style={{ "--lv-radar-ratio": map.width / map.height } as CSSProperties}
		>
			<Rule note={shown ? radarNote(markers, extras) : null}>On the map</Rule>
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
							sizes={MAP_SIZES}
							src={
								overview
									? `/assets/maps/overview/${match.mapId}.webp`
									: `/assets/maps/radar/${match.mapId}.png`
							}
							width={overview?.width ?? map.width}
						/>
						{/* A click on the map itself closes the card. */}
						{open ? (
							<button
								aria-label="Close the details"
								className="lv-radar__clear"
								onClick={closeCard}
								tabIndex={-1}
								type="button"
							/>
						) : null}
						{extras?.hatch ? (
							<span
								aria-label={hatchName}
								className="lv-hatch"
								data-testid="radar-hatch"
								role="img"
								style={spotStyle(extras.hatch)}
								title={hatchName}
							/>
						) : null}
						{extras ? (
							<RadarObjectiveLayer
								marks={extras.objective}
								onPick={choose}
								picked={picked}
							/>
						) : null}
						{extras?.tanks.map((tank) => (
							<button
								aria-label={`Tank, ${Math.round(tank.health * 100)}% health`}
								aria-pressed={picked("tank", tank.id)}
								className={`lv-tank ${picked("tank", tank.id) ? "is-picked" : ""}`}
								data-testid="radar-tank"
								key={tank.id}
								onClick={() => choose("tank", tank.id)}
								style={spotStyle(tank, { "--lv-hp": tank.health })}
								title={`Tank, ${Math.round(tank.health * 100)}% health`}
								type="button"
							>
								<TankFace />
							</button>
						))}
						{extras?.robots.map((robot) => (
							<button
								aria-label={`${robot.label}${healthWords(robot.health)}`}
								aria-pressed={picked("robot", robot.id)}
								className={`lv-bot ${robot.giant ? "is-giant" : ""} ${robot.bomb ? "has-bomb" : ""} ${picked("robot", robot.id) ? "is-picked" : ""}`}
								data-testid="radar-robot"
								key={robot.id}
								onClick={() => choose("robot", robot.id, robotLook(robot))}
								style={spotStyle(robot, { "--lv-yaw": `${-robot.yaw}deg` })}
								title={robot.label}
								type="button"
							>
								{/* Where the robot looks, as a merc's notch. */}
								<i className="lv-bot__aim" />
								<RobotIcon robot={robot} />
							</button>
						))}
						{extras?.bomb ? (
							<span
								aria-label={groundName}
								className="lv-bomb"
								data-testid="radar-bomb"
								role="img"
								style={spotStyle(extras.bomb)}
								title={groundName}
							/>
						) : null}
						{pins.map((marker) => (
							<button
								aria-label={`${marker.label}${marker.alive ? healthWords(marker.health) : ", down"}`}
								aria-pressed={picked("merc", marker.id)}
								className={`lv-pin is-${marker.team} ${marker.isYou ? "is-you" : ""} ${marker.alive ? "" : "is-down"} ${carrier === marker.id ? "has-bomb" : ""} ${picked("merc", marker.id) ? "is-picked" : ""}`}
								data-testid="radar-merc"
								key={marker.id}
								onClick={() => choose("merc", marker.id)}
								style={spotStyle(marker, {
									"--lv-dx": `${marker.dx}px`,
									"--lv-dy": `${marker.dy}px`,
									"--lv-yaw": `${-marker.yaw}deg`,
								})}
								title={marker.label}
								type="button"
							>
								{marker.alive ? <i className="lv-pin__aim" /> : null}
								<MercFace marker={marker} />
							</button>
						))}
					</div>
					{pick ? (
						<RadarCard
							carried={words?.carried ?? "Bomb"}
							key={`${pickKey?.kind}:${pickKey?.id}`}
							onClose={closeCard}
							pick={pick}
							top={pickSpot(pick).top > 52}
						/>
					) : null}
					{shown ? null : (
						<p className="lv-radar__wait" role="status">
							Waiting for positions from the server
						</p>
					)}
				</div>
				{rows.length > 0 ? (
					<RadarSide
						carrier={carrier}
						extras={extras}
						onPick={pickMerc}
						phase={match.phase}
						pickedId={open && pickKey?.kind === "merc" ? pickKey.id : null}
						rows={rows}
					/>
				) : null}
			</div>
		</section>
	);
}
