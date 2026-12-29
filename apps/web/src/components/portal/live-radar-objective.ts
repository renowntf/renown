// What the live radar draws of the objective (game-data
// live-radar-objective.ts): Attack on Teufort's payload cart, its track and
// the checkpoints, control points or hill, and Renown's own goals (the
// Escort's Civilian and drop point, the Raid's point, the extraction
// Teleporter). live-radar-objective-layer.tsx draws it; a report without an
// objective (Mann vs. Machine, or an older game server) draws none of it.

import type {
	LiveRadar,
	RadarGoalKind,
	RadarObjective,
	RadarObjectiveWords,
	RadarTeam,
} from "@renown/game-data";
import { RADAR_GOAL_NAMES, radarObjectiveWords } from "@renown/game-data";

import type { RadarMap } from "./live-radar-maps.generated";

/** A spot on the picture, in percent from its left and top edges. */
interface Spot {
	left: number;
	top: number;
}

export interface RadarCartMarker extends Spot {
	/** How far along its track, from 0 to 1. */
	progress: number;
	/** Robots pushing it; null when the server cannot tell. */
	pushers: number | null;
}

export interface RadarPointMarker extends Spot {
	index: number;
	/** What the point is called on the map and in the key. */
	label: string;
	owner: RadarTeam | null;
}

export interface RadarGoalMarker extends Spot {
	down: boolean;
	health: { max: number; now: number } | null;
	/** Stands for the goal across reports. */
	id: string;
	kind: RadarGoalKind;
	/** A Raid point's letter. */
	label: string | null;
	/** What it is called, as "Raid point B". */
	name: string;
	/** The escort's walk or the Raid point's capture, from 0 to 1. */
	progress: number | null;
}

export interface RadarObjectiveMarks {
	cart: RadarCartMarker | null;
	goals: RadarGoalMarker[];
	objective: RadarObjective | null;
	points: RadarPointMarker[];
	/** The cart's track as SVG points on a 100 by 100 box; null for none. */
	track: string | null;
	words: RadarObjectiveWords;
}

function percent(value: number): number {
	return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

/** Where a spot of the map (Hammer units: x east, y north) sits on its
 * picture. Every marker of the live radar goes through here, so the picture
 * and the markers turn together (live-radar-orientation.test.ts). */
export function placeOnMap(map: RadarMap, x: number, y: number): Spot {
	return {
		left: percent(((x - map.x0) / map.cell / map.width) * 100),
		top: percent(((map.y0 - y) / map.cell / map.height) * 100),
	};
}

/** A point's name in the key: who holds it, in the objective's words. */
export function radarPointWords(
	objective: RadarObjective | null,
	owner: RadarTeam | null
): string {
	const { point } = radarObjectiveWords(objective ?? undefined);
	if (objective === "payload") {
		// The robots (BLU) take each checkpoint from RED in turn.
		return owner === "blu" ? `${point} taken` : point;
	}
	if (owner === null) {
		return point;
	}
	return `${point}, ${owner === "blu" ? "BLU" : "RED"}`;
}

/** A goal's name, with a Raid point's letter. */
export function radarGoalName(kind: RadarGoalKind, label?: string): string {
	return label ? `${RADAR_GOAL_NAMES[kind]} ${label}` : RADAR_GOAL_NAMES[kind];
}

/** The objective's markers on the map's picture. */
export function radarObjective(
	radar: LiveRadar,
	map: RadarMap
): RadarObjectiveMarks {
	const objective = radar.objective ?? null;
	const cart = radar.cart
		? {
				...placeOnMap(map, radar.cart.x, radar.cart.y),
				progress: Math.min(1, Math.max(0, radar.cart.progress)),
				pushers: radar.cart.pushers ?? null,
			}
		: null;
	const track =
		radar.track && radar.track.length >= 2
			? radar.track
					.map((spot) => {
						const at = placeOnMap(map, spot.x, spot.y);
						return `${at.left},${at.top}`;
					})
					.join(" ")
			: null;
	const points = [...(radar.points ?? [])]
		.sort((a, b) => a.index - b.index)
		.map((point) => ({
			...placeOnMap(map, point.x, point.y),
			index: point.index,
			label: radarPointWords(objective, point.owner),
			owner: point.owner,
		}));
	const goals = (radar.goals ?? []).map(
		(goal): RadarGoalMarker => ({
			...placeOnMap(map, goal.x, goal.y),
			down: goal.down === true,
			health:
				typeof goal.health === "number" && typeof goal.maxHealth === "number"
					? { max: goal.maxHealth, now: goal.health }
					: null,
			id: `${goal.kind}:${goal.label ?? ""}`,
			kind: goal.kind,
			label: goal.label ?? null,
			name: radarGoalName(goal.kind, goal.label),
			progress: typeof goal.progress === "number" ? goal.progress : null,
		})
	);
	return {
		cart,
		goals,
		objective,
		points,
		track,
		words: radarObjectiveWords(objective ?? undefined),
	};
}

/** Whether the objective has anything to draw or to name in the key. */
export function hasRadarObjective(marks: RadarObjectiveMarks): boolean {
	return (
		marks.cart !== null ||
		marks.goals.length > 0 ||
		marks.points.length > 0 ||
		marks.track !== null
	);
}

/** "42%": how far along, rounded down so the cart never reads 100 early. */
export function progressWords(progress: number): string {
	return `${Math.floor(Math.min(1, Math.max(0, progress)) * 100)}%`;
}

/** The cart's name for a screen reader and a hover. */
export function cartWords(cart: RadarCartMarker): string {
	const pushers =
		cart.pushers && cart.pushers > 0 ? `, ${cart.pushers} pushing` : "";
	return `Payload cart, ${progressWords(cart.progress)} of the way${pushers}`;
}

/** A goal's name for a screen reader and a hover. */
export function goalWords(goal: RadarGoalMarker): string {
	if (goal.down) {
		return `${goal.name}, down`;
	}
	if (goal.progress === null) {
		return goal.name;
	}
	return goal.kind === "raid"
		? `${goal.name}, ${progressWords(goal.progress)} taken`
		: `${goal.name}, ${progressWords(goal.progress)} of the way`;
}
