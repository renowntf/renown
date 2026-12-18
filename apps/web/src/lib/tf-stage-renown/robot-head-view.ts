// A robot's head as titan.tf shows a bounty's: the head alone, cut off below
// the jaw with everything it wears on it, framed in a square for a still
// picture (tools/robot-heads-render.ts draws one per robot head).
//
// Ported from titan.tf's bounty head view, titantf/titan
// apps/web/src/components/worn-look/engine-head.ts (aimHead): the same cut a
// share of the way from the neck bone up to the head bone, the same rule for
// what stays (what moves with the head), the same field of view, margin and
// three-quarter turn. Here it works on the robot titan.tf's stage builds in
// its popfile loadout (robot.ts buildRenownRobot), whose meshes are
// MeshStandardMaterial: the robot's own body drops each triangle that does
// not move with the head, where titan's shader drops each fragment.

import type * as Three from "three";

import { STAGE_YAW } from "../tf-stage/classes";
import { ITEM_MARK } from "../tf-stage/dress";
import type { BuiltMerc } from "../tf-stage/merc-build";
import { isSkinnedMesh } from "../tf-stage/tree";

/**
 * The flat cut, this share of the way from the neck bone up to the head
 * bone. The real edge is where the plating stops moving with the head
 * (keepHeadOnly); the flat cut only trims what is left of the neck.
 */
export const HEAD_CUT = 0.3;
/** The camera's field of view, in degrees. */
export const HEAD_FOV = 22;
/**
 * Room around the head in its square: what is drawn fills 1 / HEAD_MARGIN
 * of the square along its larger side, in the middle both ways, so a tall
 * hat or a helmet's crest never touches the edge.
 */
export const HEAD_MARGIN = 1.2;
/** The head's turn in the still: titan's REST_YAW, the stage's rest turn. */
export const HEAD_YAW = STAGE_YAW;
/** A vertex moves with the head when this share of its weight is on it. */
const ON_HEAD = 0.5;

/** Drawn: neither it nor a parent is hidden (bodygroups hide a parent). */
function isShown(object: Three.Object3D): boolean {
	for (let at: Three.Object3D | null = object; at; at = at.parent) {
		if (!at.visible) {
			return false;
		}
	}
	return true;
}

function isMesh(object: Three.Object3D): object is Three.Mesh {
	return (object as Partial<Three.Mesh>).isMesh === true;
}

/** Per vertex: the share of its skin weight on the head's bones (0 to 1). */
export function headShares(
	mesh: Three.SkinnedMesh,
	onHead: ReadonlySet<Three.Object3D>
): Float32Array | null {
	const index = mesh.geometry.getAttribute("skinIndex");
	const weight = mesh.geometry.getAttribute("skinWeight");
	if (!(index && weight)) {
		return null;
	}
	const share = new Float32Array(index.count);
	for (let i = 0; i < index.count; i += 1) {
		let onIt = 0;
		let total = 0;
		for (let k = 0; k < 4; k += 1) {
			const w = weight.getComponent(i, k);
			total += w;
			const bone = mesh.skeleton.bones[index.getComponent(i, k)];
			onIt += bone && onHead.has(bone) ? w : 0;
		}
		share[i] = total > 0 ? onIt / total : 0;
	}
	return share;
}

/** The geometry with only its triangles that move with the head, each
 * material group kept in its own range. */
function headTriangles(
	geometry: Three.BufferGeometry,
	share: Float32Array
): Three.BufferGeometry {
	const index = geometry.getIndex();
	const count = index ? index.count : geometry.getAttribute("position").count;
	const at = (i: number) => (index ? index.getX(i) : i);
	const groups =
		geometry.groups.length > 0
			? geometry.groups
			: [{ count, materialIndex: 0, start: 0 }];
	const kept: number[] = [];
	const ranges: { count: number; materialIndex: number; start: number }[] = [];
	for (const group of groups) {
		const start = kept.length;
		const end = Math.min(group.start + group.count, count);
		for (let i = group.start; i + 2 < end; i += 3) {
			const a = at(i);
			const b = at(i + 1);
			const c = at(i + 2);
			if (
				((share[a] ?? 0) + (share[b] ?? 0) + (share[c] ?? 0)) / 3 >=
				ON_HEAD
			) {
				kept.push(a, b, c);
			}
		}
		ranges.push({
			count: kept.length - start,
			materialIndex: group.materialIndex ?? 0,
			start,
		});
	}
	const out = geometry.clone();
	out.setIndex(kept);
	out.clearGroups();
	if (geometry.groups.length > 0) {
		for (const range of ranges) {
			out.addGroup(range.start, range.count, range.materialIndex);
		}
	}
	return out;
}

/**
 * Only what is worn on the head goes with the head: an item that mostly
 * moves with the head bone (hats, helmets, glasses, masks) stays, and one
 * that moves with the hands, neck or body (the weapon, packs, coats) is
 * hidden, even where it reaches above the cut. On the robot itself each
 * triangle that does not move with the head is dropped. Gives each skinned
 * mesh's per-vertex head share.
 */
export function keepHeadOnly(
	merc: BuiltMerc,
	head: Three.Object3D
): Map<Three.Object3D, Float32Array> {
	const onHead = new Set<Three.Object3D>();
	head.traverse((object) => {
		onHead.add(object);
	});
	const shares = new Map<Three.Object3D, Float32Array>();
	merc.root.traverse((object) => {
		if (!isMesh(object)) {
			return;
		}
		const item = Boolean(object.userData[ITEM_MARK]);
		const share = isSkinnedMesh(object) ? headShares(object, onHead) : null;
		if (!share) {
			// A rigid item stays only when it hangs off the head.
			if (item && !isUnder(object, head)) {
				object.visible = false;
			}
			return;
		}
		shares.set(object, share);
		if (item) {
			// An item goes or stays whole.
			const mean = share.reduce((a, b) => a + b, 0) / (share.length || 1);
			if (mean < ON_HEAD) {
				object.visible = false;
			}
			return;
		}
		object.geometry = headTriangles(object.geometry, share);
	});
	return shares;
}

function isUnder(object: Three.Object3D, root: Three.Object3D): boolean {
	for (let at: Three.Object3D | null = object; at; at = at.parent) {
		if (at === root) {
			return true;
		}
	}
	return false;
}

/**
 * Everything that is drawn, in the world: each corner of a drawn triangle
 * above the cut, and each point where one of its edges crosses the cut (the
 * clipped edge the renderer draws). With the holder turned, this is what
 * the camera sees.
 */
export function drawnPoints(
	THREE: typeof Three,
	root: Three.Object3D,
	cutY: number
): Three.Vector3[] {
	root.updateMatrixWorld(true);
	const points: Three.Vector3[] = [];
	root.traverse((object) => {
		if (!(isMesh(object) && isShown(object))) {
			return;
		}
		const index = object.geometry.getIndex();
		const count = index
			? index.count
			: object.geometry.getAttribute("position").count;
		const world = new Map<number, Three.Vector3>();
		const corner = (i: number): Three.Vector3 => {
			const vertex = index ? index.getX(i) : i;
			let at = world.get(vertex);
			if (!at) {
				at = object
					.getVertexPosition(vertex, new THREE.Vector3())
					.applyMatrix4(object.matrixWorld);
				world.set(vertex, at);
				if (at.y >= cutY) {
					points.push(at);
				}
			}
			return at;
		};
		for (let i = 0; i + 2 < count; i += 3) {
			const triangle = [corner(i), corner(i + 1), corner(i + 2)];
			for (let k = 0; k < 3; k += 1) {
				const a = triangle[k] as Three.Vector3;
				const b = triangle[(k + 1) % 3] as Three.Vector3;
				if ((a.y - cutY) * (b.y - cutY) < 0) {
					points.push(a.clone().lerp(b, (cutY - a.y) / (b.y - a.y)));
				}
			}
		}
	});
	return points;
}

/** Rounds of the fit: each one brings the drawn box nearer the middle. */
const FIT_ROUNDS = 12;

/**
 * Where the camera, looking straight down -z, puts what is drawn: its
 * projected box's middle and half its larger side, in the frame's own units
 * (-1 to 1 both ways).
 */
function projectedBox(
	points: readonly Three.Vector3[],
	x: number,
	y: number,
	distance: number,
	tan: number
): { half: number; u: number; v: number } {
	let u0 = Number.POSITIVE_INFINITY;
	let u1 = Number.NEGATIVE_INFINITY;
	let v0 = Number.POSITIVE_INFINITY;
	let v1 = Number.NEGATIVE_INFINITY;
	for (const point of points) {
		const reach = (distance - point.z) * tan;
		const u = (point.x - x) / reach;
		const v = (point.y - y) / reach;
		u0 = Math.min(u0, u);
		u1 = Math.max(u1, u);
		v0 = Math.min(v0, v);
		v1 = Math.max(v1, v);
	}
	return {
		half: Math.max(u1 - u0, v1 - v0) / 2,
		u: (u0 + u1) / 2,
		v: (v0 + v1) / 2,
	};
}

/**
 * The head view, on a robot on its own holder at the scene's origin:
 * everything below a level cut under the jaw is to be clipped away, the
 * robot moves so its head is over the origin, the holder turns by HEAD_YAW,
 * and the camera frames what is drawn (head, hat, helmet; never the cut
 * away neck) as the picture shows it: in the middle both ways, its larger
 * side 1 / HEAD_MARGIN of the square, so a tall hat still fits and every
 * robot is framed the same. Returns the cut for the renderer, or null when
 * the robot has no head bone (it is then framed whole).
 */
export function aimRobotHead(
	THREE: typeof Three,
	camera: Three.PerspectiveCamera,
	merc: BuiltMerc,
	holder: Three.Object3D
): Three.Plane | null {
	holder.rotation.y = 0;
	holder.updateMatrixWorld(true);
	const { head } = merc;
	let cutY = Number.NEGATIVE_INFINITY;
	if (head) {
		const top = head.getWorldPosition(new THREE.Vector3());
		const neck = merc.root
			.getObjectByName("bip_neck")
			?.getWorldPosition(new THREE.Vector3());
		const lift = (top.y - (neck?.y ?? top.y - 0.08)) * HEAD_CUT;
		cutY = (neck?.y ?? top.y - 0.08) + lift;
		keepHeadOnly(merc, head);
		merc.root.position.x -= top.x;
		merc.root.position.z -= top.z;
	}
	// Measured after the turn: what the camera sees.
	holder.rotation.y = HEAD_YAW;
	const points = drawnPoints(THREE, holder, cutY);
	if (points.length === 0) {
		throw new Error("nothing of the robot is left to frame");
	}
	const box = new THREE.Box3().setFromPoints(points);
	const depth = (box.min.z + box.max.z) / 2;
	const tan = Math.tan(((HEAD_FOV / 2) * Math.PI) / 180);
	const fill = 1 / HEAD_MARGIN;
	let x = (box.min.x + box.max.x) / 2;
	let y = (box.min.y + box.max.y) / 2;
	let distance =
		box.max.z +
		(Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2 / tan) *
			HEAD_MARGIN;
	for (let round = 0; round < FIT_ROUNDS; round += 1) {
		const seen = projectedBox(points, x, y, distance, tan);
		// The box's middle to the frame's middle, at the box's own depth,
		// then nearer or further until its larger side fills its share.
		x += seen.u * (distance - depth) * tan;
		y += seen.v * (distance - depth) * tan;
		distance = depth + ((distance - depth) * seen.half) / fill;
	}
	// Level with the middle of the head: the cut sits below eye level, so it
	// is seen from above and never shows.
	camera.fov = HEAD_FOV;
	camera.aspect = 1;
	camera.position.set(x, y, distance);
	camera.lookAt(x, y, 0);
	camera.updateProjectionMatrix();
	camera.updateMatrixWorld(true);
	return head ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -cutY) : null;
}
