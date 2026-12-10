// The squad's spot on the lobby's live map (map-scene.ts) when the map has
// one fixed by hand (lobby-spots.ts): no search, just the spot turned from
// Hammer units into the scene's, and a few rays for the room the camera has
// in front of the squad and over it.

import type * as Three from "three";

import { lobbySpotsOf, slotOffsets } from "./lobby-spots";
import { raysOf, solidsOf } from "./map-scene-rays";
import type { Spot } from "./map-scene-spots";

/** Scene units per Hammer unit when the map file does not say
 * (tools/map3d/world.py SCALE, kept in the file's extras). */
const DEFAULT_SCALE = 1 / 50;
/** The largest squad: the room over every merc of it is measured. */
const FULL_SQUAD = 10;
/** The highest room over the squad worth knowing. */
const CEILING_REACH = 12;
const MAP_FILE = /([^/]+)\.glb$/;

/** The map a scene's file is of: /assets/maps/3d/<map>.glb. */
export function mapOfUrl(url: string): string {
	return MAP_FILE.exec(url)?.[1] ?? "";
}

/** The map's fixed spots in the scene's units, or none when it has no spot
 * in lobby-spots.ts. The scene is (x, z, -y) of the map times its scale
 * (tools/map3d/world.py to_scene). The squad faces the camera, so the
 * camera looks the other way. `reach` is the farthest the camera may stand
 * back. */
export function fixedSpots(
	THREE: typeof Three,
	root: Three.Object3D,
	url: string,
	reach: number
): Spot[] {
	const spots = lobbySpotsOf(mapOfUrl(url));
	if (spots.length === 0) {
		return [];
	}
	const scale = Number(root.userData?.scale) || DEFAULT_SCALE;
	// Only clear() is asked, which reads no baked light.
	const rays = raysOf(THREE, solidsOf(THREE, root), () => 1);
	const up = new THREE.Vector3(0, 1, 0);
	return spots.map((spot) => {
		const [x, y, z] = spot.origin;
		const turn = THREE.MathUtils.degToRad(spot.yaw);
		const ground = new THREE.Vector3(x * scale, z * scale, -y * scale);
		// Source's forward (cos, sin, 0) and right (sin, -cos, 0) in the scene.
		const facing = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn));
		const right = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
		const room = Math.min(
			rays.clear(ground.clone().addScaledVector(up, 1), facing, reach),
			rays.clear(ground.clone().addScaledVector(up, 1.8), facing, reach)
		);
		// The room over the whole squad, each merc where slotOffsets stands
		// it: the camera stays under the lowest roof over any of them.
		let ceiling = CEILING_REACH;
		for (const [forward, across] of slotOffsets(FULL_SQUAD)) {
			const feet = ground
				.clone()
				.addScaledVector(facing, forward * scale)
				.addScaledVector(right, across * scale)
				.addScaledVector(up, 0.05);
			ceiling = Math.min(ceiling, rays.clear(feet, up, CEILING_REACH));
		}
		return { ceiling, ground, heading: facing.clone().negate(), room };
	});
}
