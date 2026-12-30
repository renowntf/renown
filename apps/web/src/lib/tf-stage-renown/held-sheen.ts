// The killstreak sheen on the weapon in a merc's hands: a Renown sheen the
// merc put on that weapon, or the sheen of his own TF2 killstreak kit. It is
// the same light the Store's guns wear (components/portal/sheen-shader.ts),
// laid along the gun as he holds it.
//
// Every stage builds its mercs with buildRenownMerc (merc.ts), which calls
// this once, so the loadout, the lobby, the podium and the end screen all
// show it. The sheen reads the clock when the gun is drawn, so a stage has
// nothing to step, and a merc in a taunt keeps his sheen. A stage that is
// not drawing spends nothing on it. With reduced motion it is one still
// streak. Low performance mode never builds a stage at all.

import { sheens, type TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";

import { addSheen, type SheenUniforms } from "@/components/portal/sheen-shader";
import {
	SHEEN_PERIOD,
	STILL_SHEEN,
	sheenAt,
} from "@/components/portal/sheen-time";

import { GUN_BONE, HELD_MARK } from "../tf-stage/dress";
import { isSkinnedMesh, materialsOf } from "../tf-stage/tree";
import { type ClassCatalog, wornEntry } from "./catalog";

/** TF2's killstreak tier from which a weapon has a sheen (Specialized). */
const SHEEN_TIER = 2;
/** Team Shine on a merc of the site, who is always RED: the red TF2 gives
 * the sheen, brighter than the team's cloth so it reads as light. */
const TEAM_SHINE_RED = "#ff4632";

/**
 * TF2's number of the sheen on the weapon he holds, or undefined. `held` is
 * the slot of that weapon (mercOutfit). A Renown sheen is only ever sent for
 * an item with no killstreak kit of its own, so the two never compete.
 */
export function heldSheen(
	catalog: ClassCatalog,
	loadout: TfClassLoadout,
	held: string | undefined
): number | undefined {
	const item = held
		? loadout.find((worn) => wornEntry(catalog, worn)?.s === held)
		: undefined;
	if (!item) {
		return;
	}
	return (
		item.renownSheen ??
		((item.killstreak ?? 0) >= SHEEN_TIER ? item.sheen : undefined)
	);
}

/** The light of a sheen number, or undefined for one TF2 does not have. */
export function sheenTint(sheen: number | undefined): string | undefined {
	const color = sheens.find((entry) => entry.sheen === sheen)?.color;
	return color === "team" ? TEAM_SHINE_RED : color;
}

/** A held mesh, and how to get from its own space to the gun's bone. */
interface HeldPart {
	mesh: Three.SkinnedMesh;
	toBone: Three.Matrix4;
}

/** The meshes of the weapon in his hands (putOn marks them). */
function heldParts(root: Three.Object3D): HeldPart[] {
	const parts: HeldPart[] = [];
	root.traverse((child) => {
		if (!(isSkinnedMesh(child) && child.userData[HELD_MARK])) {
			return;
		}
		const { boneInverses, bones } = child.skeleton;
		const gunBone = bones.findIndex((bone) => GUN_BONE.test(bone.name));
		const toBone = boneInverses[Math.max(gunBone, 0)];
		if (toBone) {
			parts.push({ mesh: child, toBone });
		}
	});
	return parts;
}

/**
 * The gun's own frame, from its bone's space: its longest side along x from
 * -0.5 to 0.5, the next one along y, the thinnest along z. Null when there
 * is nothing to measure. Every part of a gun shares the frame, so the sheen
 * crosses the whole weapon as one.
 */
export function gunFrame(
	THREE: typeof Three,
	parts: readonly HeldPart[]
): Three.Matrix4 | null {
	const box = new THREE.Box3();
	for (const { mesh, toBone } of parts) {
		if (!mesh.geometry.boundingBox) {
			mesh.geometry.computeBoundingBox();
		}
		if (mesh.geometry.boundingBox) {
			box.union(mesh.geometry.boundingBox.clone().applyMatrix4(toBone));
		}
	}
	const size = box.getSize(new THREE.Vector3());
	const sides = size.toArray();
	const longest = Math.max(...sides);
	if (box.isEmpty() || !(longest > 0)) {
		return null;
	}
	const order = [0, 1, 2].sort((a, b) => (sides[b] ?? 0) - (sides[a] ?? 0));
	const centre = box.getCenter(new THREE.Vector3()).toArray();
	const rows = order.flatMap((axis) => {
		const row = [0, 0, 0, -(centre[axis] ?? 0) / longest];
		row[axis] = 1 / longest;
		return row;
	});
	return new THREE.Matrix4().fromArray([...rows, 0, 0, 0, 1]).transpose();
}

/**
 * Puts a sheen on the weapon in the merc's hands. Nothing happens without a
 * sheen or a weapon. The materials belong to this merc alone and are freed
 * with him.
 */
export function wearHeldSheen(
	THREE: typeof Three,
	root: Three.Object3D,
	sheen: number | undefined,
	reducedMotion: boolean
): boolean {
	const tint = sheenTint(sheen);
	const parts = tint ? heldParts(root) : [];
	const frame = gunFrame(THREE, parts);
	if (!(tint && frame)) {
		return false;
	}
	const uniforms: SheenUniforms = {
		uSheenAt: { value: STILL_SHEEN.at },
		uSheenPower: { value: STILL_SHEEN.power },
		uSheenTint: { value: new THREE.Color(tint) },
	};
	const step = () => {
		const { at, power } = sheenAt(
			(performance.now() / 1000 / SHEEN_PERIOD) % 1
		);
		uniforms.uSheenAt.value = at;
		uniforms.uSheenPower.value = power;
	};
	for (const { mesh, toBone } of parts) {
		const toGun = frame.clone().multiply(toBone);
		for (const material of materialsOf(mesh)) {
			const standard = material as Three.MeshStandardMaterial;
			if (standard.isMeshStandardMaterial) {
				addSheen(standard, uniforms, toGun);
			}
		}
		if (!reducedMotion) {
			mesh.onBeforeRender = step;
		}
	}
	return true;
}
