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
/** Room around the head in its square. */
export const HEAD_MARGIN = 1.14;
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
			if (((share[a] ?? 0) + (share[b] ?? 0) + (share[c] ?? 0)) / 3 >= ON_HEAD) {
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
 * mesh's per-vertex head share, for the framing.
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

/** What is left above the cut, as the camera sees it at the head's turn:
 * x across, z toward the camera. */
function boxAboveCut(
	THREE: typeof Three,
	root: Three.Object3D,
	shares: ReadonlyMap<Three.Object3D, Float32Array>,
	cutY: number
): Three.Box3 {
	const box = new THREE.Box3();
	const v = new THREE.Vector3();
	const cos = Math.cos(HEAD_YAW);
	const sin = Math.sin(HEAD_YAW);
	root.traverse((object) => {
		if (!(isMesh(object) && isShown(object))) {
			return;
		}
		const positions = object.geometry.getAttribute("position");
		const share = object.userData[ITEM_MARK] ? undefined : shares.get(object);
		for (let i = 0; i < positions.count; i += 1) {
			if (share && (share[i] ?? 0) < ON_HEAD) {
				continue;
			}
			object.getVertexPosition(i, v).applyMatrix4(object.matrixWorld);
			if (v.y >= cutY) {
				box.expandByPoint(
					v.set(v.x * cos + v.z * sin, v.y, -v.x * sin + v.z * cos)
				);
			}
		}
	});
	return box;
}

/**
 * The head view, on a robot on its own holder at the scene's origin, not
 * yet turned: everything below a level cut under the jaw is to be clipped
 * away, the robot moves so its head is over the origin, and the camera
 * frames what is left (head, hat, helmet), so a tall hat still fits. Turn
 * the holder by HEAD_YAW before drawing. Returns the cut for the renderer,
 * or null when the robot has no head bone (it is then framed whole).
 */
export function aimRobotHead(
	THREE: typeof Three,
	camera: Three.PerspectiveCamera,
	merc: BuiltMerc,
	holder: Three.Object3D
): Three.Plane | null {
	holder.updateMatrixWorld(true);
	const { head } = merc;
	let cutY = Number.NEGATIVE_INFINITY;
	let shares = new Map<Three.Object3D, Float32Array>();
	if (head) {
		const top = head.getWorldPosition(new THREE.Vector3());
		const neck = merc.root
			.getObjectByName("bip_neck")
			?.getWorldPosition(new THREE.Vector3());
		const lift = (top.y - (neck?.y ?? top.y - 0.08)) * HEAD_CUT;
		cutY = (neck?.y ?? top.y - 0.08) + lift;
		shares = keepHeadOnly(merc, head);
		merc.root.position.x -= top.x;
		merc.root.position.z -= top.z;
		holder.updateMatrixWorld(true);
	}
	const box = boxAboveCut(THREE, holder, shares, cutY);
	if (box.isEmpty()) {
		throw new Error("nothing of the robot is left to frame");
	}
	const floor = head ? cutY : box.min.y;
	const height = box.max.y - floor;
	const centerX = (box.min.x + box.max.x) / 2;
	const centerY = floor + height / 2;
	const half = Math.max(height / 2, (box.max.x - box.min.x) / 2) * HEAD_MARGIN;
	const distance =
		half / Math.tan(((HEAD_FOV / 2) * Math.PI) / 180) + box.max.z;
	// Level with the middle of the head: the cut sits below eye level, so it
	// is seen from above and never shows.
	camera.fov = HEAD_FOV;
	camera.aspect = 1;
	camera.position.set(centerX, centerY, distance);
	camera.lookAt(centerX, centerY, 0);
	camera.updateProjectionMatrix();
	return head ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -cutY) : null;
}
