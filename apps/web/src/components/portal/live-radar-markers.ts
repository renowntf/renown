// What the live radar draws, worked out from a radar report
// (live-board-radar.tsx draws it): each merc, robot and Tank on its spot of
// the map's picture, with what a click on it shows (live-radar-card.tsx).

import type {
	LiveMatchPlayer,
	LiveRadar,
	RadarHealth,
	RadarTeam,
	TfClassId,
} from "@renown/game-data";
import {
	cleanPlayerName,
	levelClassLabel,
	robotHeadOnWave,
	robotNameOnWave,
} from "@renown/game-data";

import { radarRobotIcon } from "./live-radar-icons";
import type { RadarMap } from "./live-radar-maps.generated";
import {
	progressWords,
	type RadarCartMarker,
	type RadarGoalMarker,
	type RadarObjectiveMarks,
	radarObjective,
} from "./live-radar-objective";

/** Health as the game counts it. `now` passes `max` while overhealed. */
export interface RadarHp {
	max: number;
	now: number;
}

/** A spot on the picture, in percent from its left and top edges. */
export interface RadarSpotPercent {
	left: number;
	top: number;
}

export interface RadarMarker extends RadarSpotPercent {
	alive: boolean;
	/** A person's Steam picture, when the server knows it. Never a bot's. */
	avatarUrl: string | null;
	/** A bot on the mercs' side: it wears its class, not a picture. */
	bot: boolean;
	classId: TfClassId | null;
	/** Null from a game server older than health on the radar. */
	health: RadarHp | null;
	id: string;
	isYou: boolean;
	label: string;
	/** The merc's row on the squad, when they have one. */
	player: LiveMatchPlayer | null;
	team: RadarTeam;
	/** Degrees counterclockwise from east, as the game reports it. */
	yaw: number;
}

export interface RadarRobotMarker extends RadarSpotPercent {
	/** Carries the bomb. */
	bomb: boolean;
	classId: TfClassId | null;
	giant: boolean;
	/** A still of its own head, when its mission says which robot it is. */
	head: string | null;
	health: RadarHp | null;
	/** The wave icon it wears (a file of /assets/renown/robots), if any. */
	icon: string | null;
	id: string;
	/** Its name, and what it carries. */
	label: string;
	/** Its own name when its mission says which robot it is, else its class. */
	name: string;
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
	/** The payload cart, the points and Renown's goals, with their words. */
	objective: RadarObjectiveMarks;
	robots: RadarRobotMarker[];
	tanks: RadarTankMarker[];
}

/** The marker a click picked. A robot's game ID passes to the next robot
 * that spawns, so a robot is also known by what it looks like. */
export interface RadarPickKey {
	id: string;
	kind: "cart" | "goal" | "merc" | "robot" | "tank";
	look: string;
}

/** The picked marker, as it stands in the newest report. */
export type RadarPick =
	| { bomb: boolean; kind: "merc"; marker: RadarMarker }
	| { kind: "robot"; robot: RadarRobotMarker }
	| { kind: "tank"; tank: RadarTankMarker }
	| { cart: RadarCartMarker; kind: "cart" }
	| { goal: RadarGoalMarker; kind: "goal" };

function percent(value: number): number {
	return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

function place(map: RadarMap, x: number, y: number): RadarSpotPercent {
	return {
		left: percent(((x - map.x0) / map.cell / map.width) * 100),
		top: percent(((map.y0 - y) / map.cell / map.height) * 100),
	};
}

function hpOf(value: RadarHealth): RadarHp | null {
	return typeof value.health === "number" && typeof value.maxHealth === "number"
		? { max: value.maxHealth, now: value.health }
		: null;
}

/** Mercs closer than this (a share of the picture's height) would hide
 * each other's markers. */
const CROWD = 0.045;

/**
 * Mercs standing on one spot, fanned out in a small ring around it so each
 * face stays in sight. The offsets are in CSS pixels, so the ring keeps its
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
		const ring = members.length === 2 ? 19 : 11 + members.length * 5;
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
	return mercs.map((merc) => {
		const player = players.find((row) => row.id === merc.id) ?? null;
		const classId = merc.classId ?? player?.classId ?? null;
		const bot = merc.bot === true;
		return {
			alive: merc.alive,
			avatarUrl: bot ? null : (player?.avatarUrl ?? null),
			bot,
			classId,
			health: hpOf(merc),
			id: merc.id,
			isYou: player?.isYou === true,
			label:
				(player ? cleanPlayerName(player.displayName) : "") ||
				(classId ? levelClassLabel(classId) : "Merc"),
			player,
			team: merc.team === "blu" ? "blu" : "red",
			...place(map, merc.x, merc.y),
			yaw: Math.round(merc.yaw),
		};
	});
}

/** The robots, Tanks, bomb and hatch of a Mann vs. Machine radar. The
 * mission's name tells which robot wears an icon (robotHeadOnWave), so its
 * head and its name are that robot's own; else it goes by its class. */
export function radarExtras(
	radar: LiveRadar,
	map: RadarMap,
	missionTitle?: string
): RadarExtras {
	const carrier = radar.bomb?.carrierId ?? null;
	const objective = radarObjective(radar, map);
	const carrying = `, carrying the ${objective.words.carried.toLowerCase()}`;
	const robots = (radar.robots ?? []).map((robot): RadarRobotMarker => {
		const onWave = {
			giant: robot.giant,
			icon: robot.icon,
			mapId: radar.mapId,
			maxHealth: robot.maxHealth,
			missionTitle,
		};
		const name =
			robotNameOnWave(onWave) ??
			`${robot.giant ? "Giant " : ""}${
				robot.classId ? levelClassLabel(robot.classId) : "Robot"
			}`;
		return {
			bomb: carrier !== null && robot.id === carrier,
			classId: robot.classId,
			giant: robot.giant,
			head: robotHeadOnWave(onWave),
			health: hpOf(robot),
			icon: radarRobotIcon(robot.icon, robot.classId, robot.giant),
			id: robot.id,
			label: `${name}${carrier !== null && robot.id === carrier ? carrying : ""}`,
			name,
			...place(map, robot.x, robot.y),
			yaw: Math.round(robot.yaw),
		};
	});
	const carried =
		carrier !== null &&
		(robots.some((robot) => robot.bomb) ||
			radar.players.some((merc) => merc.id === carrier));
	return {
		bomb:
			radar.bomb && !carried ? place(map, radar.bomb.x, radar.bomb.y) : null,
		bombCarried: carried,
		hatch: radar.hatch ? place(map, radar.hatch.x, radar.hatch.y) : null,
		objective,
		robots,
		tanks: (radar.tanks ?? []).map((tank) => ({
			health: Math.min(1, Math.max(0, tank.health)),
			id: tank.id,
			...place(map, tank.x, tank.y),
		})),
	};
}

/** What tells one robot from the next one to take its game ID. */
export function robotLook(robot: RadarRobotMarker): string {
	return `${robot.icon ?? ""}:${robot.classId ?? ""}:${robot.giant ? 1 : 0}`;
}

/** The picked marker in the newest report; null once it has left the map. */
export function findRadarPick(
	key: RadarPickKey | null,
	markers: readonly RadarMarker[],
	extras: RadarExtras | null,
	carrierId: string | null
): RadarPick | null {
	if (!key) {
		return null;
	}
	if (key.kind === "merc") {
		const marker = markers.find((row) => row.id === key.id);
		return marker
			? { bomb: carrierId === marker.id, kind: "merc", marker }
			: null;
	}
	if (key.kind === "robot") {
		const robot = extras?.robots.find(
			(row) => row.id === key.id && robotLook(row) === key.look
		);
		return robot ? { kind: "robot", robot } : null;
	}
	if (key.kind === "cart") {
		const cart = extras?.objective.cart ?? null;
		return cart ? { cart, kind: "cart" } : null;
	}
	if (key.kind === "goal") {
		const goal = extras?.objective.goals.find((row) => row.id === key.id);
		return goal ? { goal, kind: "goal" } : null;
	}
	const tank = extras?.tanks.find((row) => row.id === key.id);
	return tank ? { kind: "tank", tank } : null;
}

/** Where the picked marker stands, so its card keeps off it. */
export function pickSpot(pick: RadarPick): RadarSpotPercent {
	switch (pick.kind) {
		case "merc":
			return pick.marker;
		case "robot":
			return pick.robot;
		case "cart":
			return pick.cart;
		case "goal":
			return pick.goal;
		default:
			return pick.tank;
	}
}

/** Health for a screen reader and a hover: "120 of 150 health". */
export function healthWords(health: RadarHp | null): string {
	return health ? `, ${health.now} of ${health.max} health` : "";
}

/** How full a health bar is, from 0 to 1. Overheal still reads full. */
export function healthShare(health: RadarHp): number {
	return health.max > 0 ? Math.min(1, Math.max(0, health.now / health.max)) : 0;
}

/** A health bar's colour: fine, hurt, or nearly gone. */
export function healthGrade(share: number): "fine" | "hurt" | "low" {
	if (share < 0.25) {
		return "low";
	}
	return share < 0.5 ? "hurt" : "fine";
}

/** What the radar's head says: who is up, and what the robots field. */
export function radarNote(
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
	if (extras?.objective.cart) {
		parts.push(`cart ${progressWords(extras.objective.cart.progress)}`);
	}
	return parts.join(", ");
}
