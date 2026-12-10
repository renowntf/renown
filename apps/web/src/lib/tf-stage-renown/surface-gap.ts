// How far a palm is from the surface of the weapon in his hands, as drawn
// now, in cm. The stage's own measure (mesh-gap's gripOf) takes the nearest
// vertex, which is right for a gun but not for a long pole: a staff or a
// picket sign has vertices only at the ends of each straight stretch, so a
// hand closed round the middle of it reads 20 to 40 cm off. This takes the
// nearest point of any triangle instead.

import type * as Three from "three";
import { Triangle, Vector3 } from "three";

import { HELD_MARK } from "../tf-stage/dress";
import { drawnMeshes, type Grip, palm } from "../tf-stage/mesh-gap";
import { NODE_KIT } from "./grip";

/** Each vertex of a mesh where it is drawn now, in world space. */
function posedVertices(mesh: Three.SkinnedMesh): Vector3[] {
	const { count } = mesh.geometry.getAttribute("position");
	const out: Vector3[] = [];
	for (let index = 0; index < count; index += 1) {
		out.push(
			mesh
				.getVertexPosition(index, new Vector3())
				.applyMatrix4(mesh.matrixWorld)
		);
	}
	return out;
}

/** The nearest point of these meshes' triangles to a point, in cm.
 * Infinity when there is none. */
export function surfaceGap(
	meshes: readonly Three.SkinnedMesh[],
	to: Three.Vector3
): number {
	const triangle = new Triangle();
	const near = new Vector3();
	let best = Number.POSITIVE_INFINITY;
	for (const mesh of meshes) {
		const posed = posedVertices(mesh);
		const index = mesh.geometry.getIndex();
		const corners = index ? index.count : posed.length;
		const corner = (at: number) =>
			posed[index ? index.getX(at) : at] as Vector3;
		for (let at = 0; at + 2 < corners; at += 3) {
			triangle.set(corner(at), corner(at + 1), corner(at + 2));
			triangle.closestPointToPoint(to, near);
			best = Math.min(best, near.distanceTo(to));
		}
	}
	return best * 100;
}

/** How far each palm is from the surface of the weapon he holds. */
export function surfaceGrip(merc: Three.Object3D): Grip {
	const held = drawnMeshes(merc, (mesh) => Boolean(mesh.userData[HELD_MARK]));
	const { THREE } = NODE_KIT;
	return {
		left: surfaceGap(held, palm(THREE, merc, "L")),
		right: surfaceGap(held, palm(THREE, merc, "R")),
	};
}
