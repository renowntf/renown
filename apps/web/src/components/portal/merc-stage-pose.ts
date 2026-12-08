// A merc in their own TF2 loadout, standing in TF2's stand pose for the
// weapon they hold, breathing. Shared by the loadout card (merc-stage) and
// the podium (podium-stage); the dressing itself is merc-dress.ts.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";

import { showBodygroups } from "./merc-bodygroups";
import {
	applyStance,
	type DressedMerc,
	noteRestPose,
	putOn,
	stanceFor,
	tfCatalog,
	tfStances,
} from "./merc-dress";
import { dressFor } from "./merc-outfit";

/** Breathing: [bone, how far it rocks, in radians]. TF2's stand poses are
 * still frames, so the chest rises and the head settles. */
const BREATH_BONES: readonly [string, number][] = [
	["bip_spine_2", 0.012],
	["bip_spine_3", 0.018],
	["bip_head", -0.02],
];
/** One breath takes about three and a half seconds. */
export const BREATH_SPEED = 1.8;

/** A bone that breathes: rocked about its own side axis from its pose. */
export interface BreathPart {
	amount: number;
	base: Three.Quaternion;
	bone: Three.Object3D;
}

export interface StanceDress {
	breath: BreathPart[];
	/** What was put on, to take off again; null when nothing was. */
	dressed: DressedMerc | null;
	/** True once the merc stands in a stand pose; else it plays its idle. */
	posed: boolean;
}

/**
 * Puts the loadout on the merc and the stand pose for its held weapon. With
 * no catalog or no poses the merc stays in stock (or dressed but unposed)
 * and plays its idle. Null when current() turned false on the way: the
 * caller no longer wants this merc.
 */
export async function dressInStance(
	THREE: typeof Three,
	load: (url: string) => Promise<{ scene: Three.Object3D }>,
	merc: Three.Object3D,
	classId: TfClassId,
	loadout: TfClassLoadout,
	{
		current = () => true,
		paintless = false,
	}: {
		current?: () => boolean;
		/** Leave the items unpainted, for a merc drawn as a flat shadow. */
		paintless?: boolean;
	} = {}
): Promise<StanceDress | null> {
	noteRestPose(THREE, merc);
	// Stock first, so a merc whose catalog never comes is still drawn right.
	showBodygroups(merc);
	const breath: BreathPart[] = [];
	let dressed: DressedMerc | null = null;
	let posed = false;
	try {
		const [catalog, stances] = await Promise.all([
			tfCatalog(classId),
			tfStances(classId),
		]);
		if (!current()) {
			return null;
		}
		const outfit = dressFor(catalog, loadout);
		dressed = await putOn(THREE, load, merc, outfit, paintless);
		if (!current()) {
			dressed.undress();
			return null;
		}
		const stance = stanceFor(stances, outfit.held);
		if (stance) {
			const moved = applyStance(merc, stance);
			for (const [name, amount] of BREATH_BONES) {
				const part = moved.find((entry) => entry.bone.name === name);
				if (part) {
					breath.push({ amount, base: part.base, bone: part.bone });
				}
			}
			posed = true;
		}
	} catch {
		// No catalog or no poses: the merc stands in stock, idling.
	}
	return { breath, dressed, posed };
}

/** Rocks the breathing bones to one point of the breath, wave in -1..1. */
export function createBreather(THREE: typeof Three) {
	const axis = new THREE.Vector3(1, 0, 0);
	const turn = new THREE.Quaternion();
	return (parts: readonly BreathPart[], wave: number) => {
		for (const part of parts) {
			turn.setFromAxisAngle(axis, part.amount * wave);
			part.bone.quaternion.copy(part.base).multiply(turn);
		}
	};
}
