// Where the squad stands on the lobby's live map (map-scene.ts): the map's
// fixed spots when lobby-spots.ts has them (map-scene-fixed.ts), else from
// the map's spectator shots, a patch of open, flat ground with room behind
// for the camera and a view past it, judged with rays against the world
// (map-scene-rays.ts) once per map and kept in local storage.

import type * as Three from "three";

import { fixedSpots } from "./map-scene-fixed";
import {
	type Floor,
	lightReader,
	type Rays,
	raysOf,
	solidsOf,
} from "./map-scene-rays";

/** The squad's distance before the canvas size is known. */
export const NOMINAL_DISTANCE = 3.3;
/** The farthest the camera stands back (a small squad on a phone). */
export const MAX_DISTANCE = 9;
/** Turns tried around each shot's own heading. */
const YAWS = [
	0,
	0.4,
	-0.4,
	0.8,
	-0.8,
	1.2,
	-1.2,
	1.6,
	-1.6,
	2.2,
	-2.2,
	Math.PI,
];

export interface Shot {
	fov: number;
	position: [number, number, number];
	target: [number, number, number];
}

export interface Spot {
	/** How much room over the spot, up to the first ceiling. */
	ceiling: number;
	/** The point on the floor the squad's front merc stands on. */
	ground: Three.Vector3;
	/** Which way the camera looks, level. */
	heading: Three.Vector3;
	/** How far back the camera can stand before it is in a wall. */
	room: number;
}

/** How level the squad's floor must be, strictest first: the first level
 * any spot of a map passes is used. Up to `misses` floor checks may fail;
 * the rest must be the map's own ground (no hatch, crate or rock), at most
 * `rise` above or below the squad's feet and at least `upright` level, with
 * `side` clear to each side at chest height (a rock or wall beside the
 * squad crowds it), and at most `blocked` of the camera's views to the
 * squad cut by something in front of it (a cart, a railing). */
const LEVELS = [
	{ blocked: 0, misses: 0, rise: 0.05, side: 2.4, upright: 0.98 },
	{ blocked: 0, misses: 1, rise: 0.12, side: 1.8, upright: 0.94 },
	{ blocked: 1, misses: 3, rise: 0.25, side: 1, upright: 0.85 },
	// Last: as the lobby picked before levels, so a map always has a spot.
	{ blocked: 1, misses: 7, rise: 0.35, side: 0, upright: 0.75 },
] as const;
type Level = (typeof LEVELS)[number];

/** Where along a shot's look the squad may stand: just short of what the
 * shot looks at, and two places on the way there. */
const ALONG_LOOK = [1, 0.72, 0.5] as const;
/** How far to each side of a shot's look more places are tried, when none
 * on the look itself is level enough. */
const ASIDE = [3, -3] as const;

interface Start {
	ceiling: number;
	ground: Three.Vector3;
	look: Three.Vector3;
}

/** The places on the map's own level ground a shot looks over (or, with
 * `aside`, that far beside its look), with the room over each. None where
 * the roof is too low for the camera. */
function groundsOf(
	THREE: typeof Three,
	rays: Rays,
	shot: Shot,
	aside = 0
): Start[] {
	const up = new THREE.Vector3(0, 1, 0);
	const from = new THREE.Vector3(...shot.position);
	const look = new THREE.Vector3(...shot.target).sub(from).normalize();
	const beside = new THREE.Vector3(look.z, 0, -look.x).normalize();
	const hit = rays.hit(from, look, 80);
	if (!hit) {
		return [];
	}
	const starts: Start[] = [];
	for (const share of ALONG_LOOK) {
		const along = hit.distance * share - 0.8;
		if (along < 3) {
			continue;
		}
		const probe = from
			.clone()
			.addScaledVector(look, along)
			.addScaledVector(beside, aside)
			.addScaledVector(up, 0.3);
		const floor = rays.floorUnder(probe);
		if (!floor?.ground || floor.upright < 0.94) {
			continue;
		}
		const ceiling = rays.clear(
			floor.point.clone().addScaledVector(up, 0.05),
			up,
			12
		);
		if (ceiling >= 2.4) {
			starts.push({ ceiling, ground: floor.point, look });
		}
	}
	return starts;
}

/** How good a view is from behind a spot along a heading, or null when the
 * camera has no room or the floor is not even. A deep view and open sky
 * (or a high roof) read best, and are the best lit. */
function judge(
	THREE: typeof Three,
	rays: Rays,
	ground: Three.Vector3,
	ceiling: number,
	heading: Three.Vector3,
	yaw: number,
	level: Level
): { room: number; score: number } | null {
	const up = new THREE.Vector3(0, 1, 0);
	const side = new THREE.Vector3().crossVectors(heading, up);
	const chest = ground.clone().addScaledVector(up, 1);
	const probe = new THREE.Vector3();
	// The map's own level ground under every merc of a full squad, its
	// ranks behind and the floor in front: anything else (a step, a slope, a
	// hatch, a ledge) leaves some of them floating or sunk, since they all
	// stand on one level.
	let misses = 0;
	for (const [across, along] of EVEN_PROBES) {
		probe
			.copy(ground)
			.addScaledVector(side, across)
			.addScaledVector(heading, along)
			.addScaledVector(up, 0.6);
		if (!onLevel(rays.floorUnder(probe, 1.5), ground, level)) {
			misses += 1;
			if (misses > level.misses) {
				return null;
			}
		}
	}
	const even = EVEN_PROBES.length - misses;
	// Room behind for the camera (a phone's small squad puts it farther
	// back), and some to the sides for the squad.
	const room = Math.min(
		rays.clear(chest, heading.clone().negate(), MAX_DISTANCE + 0.5),
		rays.clear(
			ground.clone().addScaledVector(up, 1.8),
			heading.clone().negate(),
			MAX_DISTANCE + 0.5
		)
	);
	if (room < NOMINAL_DISTANCE + 0.4) {
		return null;
	}
	const ahead = rays.clear(chest, heading, 40);
	const left = rays.clear(chest, side.clone().negate(), 3);
	const right = rays.clear(chest, side, 3);
	if (Math.min(left, right) < level.side) {
		return null;
	}
	const wide = left + right;
	// Nothing (a desk, a bush, a railing) between the camera and the squad:
	// rays from about where the camera stands to the squad's feet and chests.
	const camera = ground
		.clone()
		.addScaledVector(heading, -NOMINAL_DISTANCE)
		.addScaledVector(up, 1.7);
	const toward = new THREE.Vector3();
	let blocked = 0;
	for (const [across, height] of SIGHT_PROBES) {
		probe
			.copy(ground)
			.addScaledVector(side, across)
			.addScaledVector(up, height);
		toward.subVectors(probe, camera);
		const length = toward.length();
		if (rays.clear(camera, toward.normalize(), length) < length - 0.3) {
			blocked += 1;
		}
	}
	if (blocked > level.blocked) {
		return null;
	}
	// Room just past the squad: a desk, barrier or railing right behind the
	// line reads as standing in it.
	let crowded = 0;
	for (const [across, height] of BEHIND_PROBES) {
		probe
			.copy(ground)
			.addScaledVector(side, across)
			.addScaledVector(up, height);
		if (rays.clear(probe, heading, BEHIND_ROOM) < BEHIND_ROOM) {
			crowded += 1;
		}
	}
	if (crowded > 2) {
		return null;
	}
	const score =
		Math.min(ahead, 30) +
		Math.min(room, MAX_DISTANCE) +
		2 * even +
		wide +
		Math.min(ceiling, 12) -
		Math.abs(yaw) -
		6 * blocked -
		5 * crowded;
	return { room, score };
}

/** Where the view to the squad is checked: across its line, at the feet
 * and at the chest. */
const SIGHT_PROBES: readonly (readonly [number, number])[] = [
	[-2.2, 0.2],
	[-1.1, 0.2],
	[0, 0.2],
	[1.1, 0.2],
	[2.2, 0.2],
	[-1.5, 1],
	[1.5, 1],
];

/** Whether a floor is the map's own ground, on the squad's level. */
function onLevel(
	floor: Floor | null,
	ground: Three.Vector3,
	level: Level
): boolean {
	return Boolean(
		floor?.ground &&
			floor.upright >= level.upright &&
			Math.abs(floor.point.y - ground.y) <= level.rise
	);
}

/** Where the squad's floor is checked, [across, along] from the middle
 * merc's feet: across a full front rank of five, under the ranks behind,
 * and in front toward the camera (a pit or drop there shows as a black
 * hole at their feet). */
const EVEN_PROBES: readonly (readonly [number, number])[] = [
	[0, 0],
	[-1.1, 0],
	[1.1, 0],
	[-2.2, 0],
	[2.2, 0],
	[-1.6, 1.2],
	[0, 1.2],
	[1.6, 1.2],
	[-0.8, 2.3],
	[0.8, 2.3],
	[0, -1.3],
	[-1.6, -1.1],
	[1.6, -1.1],
	[0, -2.6],
];

/** How much open room the squad needs just past its line. */
const BEHIND_ROOM = 2.2;
/** Where that room is checked: across the line, at knee and chest height. */
const BEHIND_PROBES: readonly (readonly [number, number])[] = [
	[-1.5, 0.45],
	[0, 0.45],
	[1.5, 0.45],
	[-1.5, 1.1],
	[0, 1.1],
	[1.5, 1.1],
];

/** The spots among some places that pass a level, each place tried at a
 * few turns around its shot's heading; null once the lobby moved on. */
async function judgeAll(
	THREE: typeof Three,
	rays: Rays,
	starts: readonly Start[],
	level: Level,
	alive: () => boolean
): Promise<(Spot & { score: number })[] | null> {
	const found: (Spot & { score: number })[] = [];
	for (const start of starts) {
		const base = Math.atan2(start.look.x, start.look.z);
		// A few thousand rays in all: a pause between places keeps each step
		// short, so the lobby never stalls while the map loads.
		// biome-ignore lint/performance/noAwaitInLoops: the pause is the point
		await new Promise((resolve) => setTimeout(resolve, 0));
		if (!alive()) {
			return null;
		}
		for (const yaw of YAWS) {
			const heading = new THREE.Vector3(
				Math.sin(base + yaw),
				0,
				Math.cos(base + yaw)
			);
			const judged = judge(
				THREE,
				rays,
				start.ground,
				start.ceiling,
				heading,
				yaw,
				level
			);
			if (judged !== null) {
				found.push({
					ceiling: start.ceiling,
					ground: start.ground,
					heading,
					room: judged.room,
					score: judged.score,
				});
			}
		}
	}
	return found;
}

/** The patch of open, flat floor the squad stands on, from the map's
 * spectator shots: where each shot looks it finds the floor, then tries a
 * few turns around the shot's heading (judge). It answers up to three
 * spots close to the best; the mission picks one. */
async function findSpots(
	THREE: typeof Three,
	root: Three.Object3D,
	light: Three.Texture,
	shots: readonly Shot[],
	alive: () => boolean
): Promise<Spot[]> {
	const rays = raysOf(THREE, solidsOf(THREE, root), lightReader(light));
	const shown = shots.slice(0, 8);
	const starts = shown.flatMap((shot) => groundsOf(THREE, rays, shot));
	let besides: Start[] | null = null;
	const found: (Spot & { score: number })[] = [];
	// The strictest level any place passes: first the places each shot looks
	// at, then places beside them.
	for (const level of LEVELS) {
		for (const round of [0, 1]) {
			if (round === 1) {
				besides ??= shown.flatMap((shot) =>
					ASIDE.flatMap((aside) => groundsOf(THREE, rays, shot, aside))
				);
			}
			// biome-ignore lint/performance/noAwaitInLoops: one level at a time
			const more = await judgeAll(
				THREE,
				rays,
				round === 0 ? starts : (besides ?? []),
				level,
				alive
			);
			if (more === null) {
				return [];
			}
			found.push(...more);
			if (found.length > 0) {
				break;
			}
		}
		if (found.length > 0) {
			break;
		}
	}
	found.sort((a, b) => b.score - a.score);
	const best = found[0]?.score ?? 0;
	return found
		.filter((spot) => spot.score >= best * 0.8)
		.slice(0, 3)
		.map((spot) => ({
			ceiling: spot.ceiling,
			ground: spot.ground,
			heading: spot.heading,
			room: spot.room,
		}));
}

/** The good spots of a map: its fixed spots, or worked out once per map
 * and kept. */
export async function spotsOf(
	THREE: typeof Three,
	root: Three.Object3D,
	light: Three.Texture,
	shots: readonly Shot[],
	url: string,
	alive: () => boolean
): Promise<Spot[]> {
	// A fixed spot needs no search: a map with one never reads the ray
	// search's kept spots.
	const fixed = fixedSpots(THREE, root, url, MAX_DISTANCE + 0.5);
	if (fixed.length > 0) {
		return fixed;
	}
	const key = `renown:map-spots:v5:${url}`;
	try {
		const kept = JSON.parse(localStorage.getItem(key) ?? "null") as
			| { ceiling: number; ground: number[]; heading: number[]; room: number }[]
			| null;
		if (Array.isArray(kept)) {
			return kept.map((spot) => ({
				ceiling: spot.ceiling,
				ground: new THREE.Vector3().fromArray(spot.ground),
				heading: new THREE.Vector3().fromArray(spot.heading),
				room: spot.room,
			}));
		}
	} catch {
		// No storage or an old entry: work it out again.
	}
	const spots = await findSpots(THREE, root, light, shots, alive);
	if (alive()) {
		try {
			localStorage.setItem(
				key,
				JSON.stringify(
					spots.map((spot) => ({
						ceiling: spot.ceiling,
						ground: spot.ground.toArray(),
						heading: spot.heading.toArray(),
						room: spot.room,
					}))
				)
			);
		} catch {
			// Full or blocked storage: it is worked out again next time.
		}
	}
	return spots;
}
