// Taunts on the mercs of the lineup's stage (lineup-stage.ts).
//
// A taunt is TF2's own animation for the merc's class, in a file of its own
// with no model in it: /assets/renown/taunts/<class>/<name>.glb. The stage's
// class models have TF2's skeleton, so a mixer plays the file on the merc as
// it stands. It blends out of the stand pose, plays, and blends back; when
// it ends the mixer lets go and the merc is as it stood before.
//
// The weapon in his hands is bonemerged onto the class's weapon_bone, a
// child of his right hand, so it moves with the taunt's animation. Whether
// a taunt keeps it there or puts it away is TF2's choice, class by class
// (taunt-weapons.ts): the Heavy cuddles Sasha, the Soldier's launcher is put
// away, and so is the weapon in every taunt item. It is shown again when
// the taunt ends. A taunt with a prop brings it along, and it goes when the
// taunt ends (lineup-stage-prop.ts).
//
// No React and no markup here.

import type * as Three from "three";

import { HELD_MARK } from "@/lib/tf-stage/dress";

import type { Built } from "./lineup-stage-kit";
import { holdProp } from "./lineup-stage-prop";
import { tauntKeepsWeapon } from "./taunt-weapons";

/** How long a taunt takes to come out of the stand pose and go back. */
export const TAUNT_FADE = 0.3;

export interface StageTaunt {
	/** A clip the class model carries itself: "proud". */
	clip?: string;
	/** Its animation file, "{class}" standing for the merc's class. */
	file?: string;
	/** A dance that goes round (the Conga): it is played over and over for
	 * this many seconds, whatever `seconds` says. */
	loops?: number;
	/** The model of its prop, "{class}" standing for the merc's class. */
	prop?: string;
	/** How long it plays before the merc stands again; 0 plays it whole. */
	seconds: number;
}

/** A taunt's clip for one class, and whether the weapon stays out in it. */
export interface TauntClip {
	clip: Three.AnimationClip;
	keepsWeapon: boolean;
	/** Its prop's model, for one play. */
	prop?: Three.Object3D | null;
}

interface ClipLoader {
	loadAsync: (
		url: string
	) => Promise<{ animations: Three.AnimationClip[]; scene?: Three.Object3D }>;
}

/** What a clip is chosen by: a merc of this stage, or of the loadout's. */
export type TauntMerc = Pick<Built, "classId" | "clips" | "holdsAsStock">;

/** Finds a taunt's clip for a merc; files are loaded once and kept. One that
 * did not load is asked for again the next time. A prop is read anew for each
 * play, and one that does not load is left out: he still taunts. */
export function tauntClips(loader: ClipLoader) {
	const files = new Map<string, Promise<Three.AnimationClip | null>>();
	return async (
		built: TauntMerc,
		taunt: StageTaunt
	): Promise<TauntClip | null> => {
		const keepsWeapon = tauntKeepsWeapon(
			taunt.file,
			built.classId,
			built.holdsAsStock
		);
		if (!taunt.file) {
			const clip = built.clips.find((entry) => entry.name === taunt.clip);
			return clip ? { clip, keepsWeapon } : null;
		}
		const url = taunt.file.replace("{class}", built.classId);
		let pending = files.get(url);
		if (!pending) {
			pending = loader
				.loadAsync(url)
				.then((gltf) => gltf.animations[0] ?? null)
				.catch(() => {
					files.delete(url);
					return null;
				});
			files.set(url, pending);
		}
		const [clip, prop] = await Promise.all([
			pending,
			taunt.prop
				? loader
						.loadAsync(taunt.prop.replace("{class}", built.classId))
						.then((gltf) => gltf.scene ?? null)
						.catch(() => null)
				: null,
		]);
		return clip ? { clip, keepsWeapon, prop } : null;
	};
}

/** What the mercs about to taunt play, once it has loaded: null for what
 * came after a taunt one of them was given later, so it never cuts that one
 * off. */
export function latestTurns() {
	let asked = 0;
	const played = new WeakMap<TauntMerc, number>();
	return async <T>(
		mercs: readonly TauntMerc[],
		load: () => Promise<T | null>
	): Promise<T | null> => {
		asked += 1;
		const turn = asked;
		const found = await load();
		if (!found || mercs.some((merc) => (played.get(merc) ?? 0) > turn)) {
			return null;
		}
		for (const merc of mercs) {
			played.set(merc, turn);
		}
		return found;
	};
}

/** The same, for one merc's taunt. */
export function latestTaunt(clipOf: ReturnType<typeof tauntClips>) {
	const latest = latestTurns();
	return (built: TauntMerc, taunt: StageTaunt): Promise<TauntClip | null> =>
		latest([built], () => clipOf(built, taunt));
}

/** The bones of loose props TF2 shows only for a moment (the Soldier's
 * rocket as he reloads): never part of a taunt. */
export const PROP_BONE = /^(rocket_|handle_|prop_bone)/;

/** The weapon in his hands as he stands (dress.ts marks it), where shown. */
export function heldMeshes(root: Three.Object3D): Three.Object3D[] {
	const held: Three.Object3D[] = [];
	root.traverse((child) => {
		if (child.visible && child.userData[HELD_MARK]) {
			held.push(child);
		}
	});
	return held;
}

/** The meshes that ride only bones of one kind: the props. */
export function meshesOn(root: Three.Object3D, kind: RegExp): Three.Object3D[] {
	const held: Three.Object3D[] = [];
	root.traverse((child) => {
		const mesh = child as Three.SkinnedMesh;
		if (!(mesh.isSkinnedMesh && mesh.visible)) {
			return;
		}
		const index = mesh.geometry.getAttribute("skinIndex");
		const weight = mesh.geometry.getAttribute("skinWeight");
		if (!(index && weight) || index.count === 0) {
			return;
		}
		// Three corners of the mesh are enough to tell a gun from a coat.
		for (const at of [0, Math.floor(index.count / 2), index.count - 1]) {
			let strongest = 0;
			for (let slot = 1; slot < 4; slot += 1) {
				if (
					weight.getComponent(at, slot) > weight.getComponent(at, strongest)
				) {
					strongest = slot;
				}
			}
			const bone = mesh.skeleton.bones[index.getComponent(at, strongest)];
			if (!(bone && kind.test(bone.name))) {
				return;
			}
		}
		held.push(mesh);
	});
	return held;
}

/** Ends a taunt: the mixer lets go, and the merc is as it stood before. */
export function endTaunt(built: Built) {
	if (!built.taunt) {
		return;
	}
	built.taunt.mixer.stopAllAction();
	built.taunt.mixer.uncacheRoot(built.root);
	built.taunt.prop?.drop();
	for (const mesh of built.taunt.hidden) {
		mesh.visible = true;
	}
	built.taunt = null;
}

/** The time in seconds a taunt runs by: the page's own clock, not the
 * frames drawn, so on a slow machine it skips frames and still ends on
 * time. */
export const clockNow = () => performance.now() / 1000;

/** Starts a taunt's clip on a merc. */
export function startTaunt(
	THREE: typeof Three,
	built: Built,
	{ clip, keepsWeapon, prop }: TauntClip,
	taunt: StageTaunt,
	reducedMotion: boolean
) {
	endTaunt(built);
	const now = clockNow();
	const mixer = new THREE.AnimationMixer(built.root);
	const action = mixer.clipAction(clip);
	const once =
		taunt.seconds > 0 ? Math.min(taunt.seconds, clip.duration) : clip.duration;
	// A clip repeats by itself until the mixer lets go of it.
	const length = taunt.loops && taunt.loops > 0 ? taunt.loops : once;
	if (reducedMotion) {
		// One still frame of the taunt, held, with no movement.
		action.play();
		action.paused = true;
		action.time = Math.min(clip.duration * 0.3, length);
	} else {
		action.fadeIn(TAUNT_FADE).play();
	}
	mixer.update(0);
	// Put away: the props, and the weapon unless the taunt keeps it in hand.
	const hidden = new Set([
		...meshesOn(built.root, PROP_BONE),
		...(keepsWeapon ? [] : heldMeshes(built.root)),
	]);
	for (const mesh of hidden) {
		mesh.visible = false;
	}
	// After that, as a prop rides the same bones.
	const held = prop ? holdProp(THREE, built.root, prop) : null;
	if (held && !reducedMotion) {
		// It does not fade with him, or it would slide in from his feet.
		mixer.clipAction(held.moves(clip)).play();
		mixer.update(0);
	}
	built.taunt = {
		action,
		at: now,
		ends: now + length,
		hidden: [...hidden],
		mixer,
		prop: held,
	};
}

/**
 * Moves a merc's taunt on to this moment. Answers false when the merc has
 * none or it has just ended, so the stand pose and breathing go on.
 */
export function stepTaunt(built: Built, reducedMotion: boolean): boolean {
	if (!built.taunt) {
		return false;
	}
	const now = clockNow();
	const delta = now - built.taunt.at;
	built.taunt.at = now;
	const left = built.taunt.ends - now;
	if (left <= 0) {
		endTaunt(built);
		return false;
	}
	// Fade back to the stand pose over the last moments.
	if (!reducedMotion && left < TAUNT_FADE) {
		built.taunt.action.setEffectiveWeight(left / TAUNT_FADE);
	}
	built.taunt.mixer.update(reducedMotion ? 0 : delta);
	return true;
}
