// Rays against the lobby's live map (map-scene.ts), for finding where the
// squad can stand: what is solid, what floor is under a point and whether
// the map's compiler lit it, and how far a ray goes before it hits
// something. Each ray is cast once and kept.

import type * as Three from "three";

import { inSkybox } from "./map-scene-dress";

/** The meshes the camera and the squad must not stand in: the map and its
 * props, not the sky, the 3D skybox or light shafts. */
export function solidsOf(
	THREE: typeof Three,
	root: Three.Object3D
): Three.Object3D[] {
	const solids: Three.Object3D[] = [];
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		const material = mesh.material as Three.Material | undefined;
		if (
			mesh.isMesh &&
			!inSkybox(mesh) &&
			material &&
			material.blending !== THREE.AdditiveBlending &&
			mesh.renderOrder !== -10
		) {
			solids.push(mesh);
		}
	});
	return solids;
}

export interface Floor {
	/** Whether it is the map's own ground (a lit world surface), not a prop:
	 * a hatch, a control point's base, a crate or a rock. */
	ground: boolean;
	point: Three.Vector3;
	/** How upright the surface is: 1 is level, 0 a wall. */
	upright: number;
}

export interface Rays {
	/** How far a ray goes before it hits something, up to far. */
	clear: (from: Three.Vector3, direction: Three.Vector3, far: number) => number;
	/** What is under a point, or null for nothing within far. */
	floorUnder: (point: Three.Vector3, far?: number) => Floor | null;
	/** What a ray hits first, or null. */
	hit: (
		from: Three.Vector3,
		direction: Three.Vector3,
		far: number
	) => Three.Intersection | null;
}

/** The baked light at a point of the lightmap atlas, 0 (none) to 1 (the
 * most it holds). The atlas is read back once, on the first question. */
export function lightReader(
	light: Three.Texture
): (uv: Three.Vector2) => number {
	let data: Uint8ClampedArray | null = null;
	let width = 0;
	let height = 0;
	return (uv) => {
		if (!data) {
			const image = light.image as HTMLImageElement | ImageBitmap;
			({ height, width } = image);
			const canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			const context = canvas.getContext("2d", { willReadFrequently: true });
			if (!(context && width && height)) {
				return 1;
			}
			context.drawImage(image, 0, 0);
			({ data } = context.getImageData(0, 0, width, height));
		}
		const x = Math.min(width - 1, Math.max(0, Math.floor(uv.x * width)));
		const y = Math.min(height - 1, Math.max(0, Math.floor(uv.y * height)));
		const at = (y * width + x) * 4;
		return Math.max(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0) / 255;
	};
}

/** The least baked light a floor needs to be stood on: below it the map's
 * compiler never lit it (a floor sealed under another, out of play), and it
 * draws black. */
const LEAST_FLOOR_LIGHT = 0.04;

export function raysOf(
	THREE: typeof Three,
	solids: Three.Object3D[],
	lightAt: (uv: Three.Vector2) => number
): Rays {
	const ray = new THREE.Raycaster();
	const down = new THREE.Vector3(0, -1, 0);
	const normal = new THREE.Vector3();
	const hit = (from: Three.Vector3, direction: Three.Vector3, far: number) => {
		ray.set(from, direction);
		ray.far = far;
		return ray.intersectObjects(solids, false)[0] ?? null;
	};
	const floorOf = (point: Three.Vector3, far: number): Floor | null => {
		const found = hit(point, down, far);
		if (!found?.face) {
			return null;
		}
		normal.copy(found.face.normal).transformDirection(found.object.matrixWorld);
		const material = (found.object as Three.Mesh)
			.material as Three.MeshBasicMaterial;
		return {
			ground: Boolean(
				material.lightMap &&
					found.uv1 &&
					lightAt(found.uv1) >= LEAST_FLOOR_LIGHT
			),
			point: found.point.clone(),
			upright: Math.abs(normal.y),
		};
	};
	// The same rays come up again for each level tried: each is cast once.
	const kept = new Map<string, number>();
	const floors = new Map<string, Floor | null>();
	const keyOf = (point: Three.Vector3, far: number, direction = down) =>
		`${point.x.toFixed(2)},${point.y.toFixed(2)},${point.z.toFixed(2)},${direction.x.toFixed(3)},${direction.y.toFixed(3)},${direction.z.toFixed(3)},${far}`;
	return {
		clear: (from, direction, far) => {
			const key = keyOf(from, far, direction);
			let distance = kept.get(key);
			if (distance === undefined) {
				distance = hit(from, direction, far)?.distance ?? far;
				kept.set(key, distance);
			}
			return distance;
		},
		floorUnder: (point, far = 30) => {
			const key = keyOf(point, far);
			if (!floors.has(key)) {
				floors.set(key, floorOf(point, far));
			}
			return floors.get(key) ?? null;
		},
		hit,
	};
}
