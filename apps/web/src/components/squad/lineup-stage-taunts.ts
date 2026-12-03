// Taunts on the mercs of the lineup's stage (lineup-stage.ts).
//
// A taunt is TF2's own animation for the merc's class, in a file of its own
// with no model in it: /assets/renown/taunts/<class>/<name>.glb. The stage's
// class models have TF2's skeleton, so a mixer plays the file on the merc as
// it stands. It blends out of the stand pose, plays, and blends back; when
// it ends the mixer lets go and the merc is as it stood before.
//
// TF2 leaves the weapon hanging in the air in some taunts (the Engineer's
// jig) and hides it in others (Schadenfreude). A file says so itself, in its
// animation's extras ({"handsFree": true}, written by the export that made
// it), and the weapon is put away while that taunt plays.
//
// No React and no markup here.

import type * as Three from "three";

import type { Built } from "./lineup-stage-kit";

/** How long a taunt takes to come out of the stand pose and go back. */
const TAUNT_FADE = 0.3;

export interface StageTaunt {
	/** A clip the class model carries itself: "proud". */
	clip?: string;
	/** Its animation file, "{class}" standing for the merc's class. */
	file?: string;
	/** Puts the weapon away while it plays, as TF2 does for a taunt that
	 * uses both hands. A file can say the same for one class. */
	handsFree?: boolean;
	/** A dance that goes round (the Conga): it is played over and over for
	 * this many seconds, whatever `seconds` says. */
	loops?: number;
	/** How long it plays before the merc stands again; 0 plays it whole. */
	seconds: number;
}

/** A taunt's clip for one class, and what its file says about it. */
export interface TauntClip {
	clip: Three.AnimationClip;
	handsFree: boolean;
}

interface ClipLoader {
	loadAsync: (url: string) => Promise<{
		animations: Three.AnimationClip[];
		parser: { json: { animations?: { extras?: { handsFree?: boolean } }[] } };
	}>;
}

/** Finds a taunt's clip for a merc; files are loaded once and kept. */
export function tauntClips(loader: ClipLoader) {
	const files = new Map<string, Promise<TauntClip | null>>();
	return (built: Built, taunt: StageTaunt): Promise<TauntClip | null> => {
		if (!taunt.file) {
			const clip = built.clips.find((entry) => entry.name === taunt.clip);
			return Promise.resolve(clip ? { clip, handsFree: false } : null);
		}
		const url = taunt.file.replace("{class}", built.classId);
		let pending = files.get(url);
		if (!pending) {
			pending = loader
				.loadAsync(url)
				.then((gltf) => {
					const clip = gltf.animations[0];
					const extras = gltf.parser.json.animations?.[0]?.extras;
					return clip ? { clip, handsFree: extras?.handsFree === true } : null;
				})
				.catch(() => null);
			files.set(url, pending);
		}
		return pending;
	};
}

/** The bones of the weapon in the merc's hands. */
const WEAPON_BONE = /^weapon_/;
/** The bones of loose props TF2 shows only for a moment (the Soldier's
 * rocket as he reloads): never part of a taunt. */
const PROP_BONE = /^(rocket_|handle_|prop_bone)/;

/** The meshes that ride only bones of one kind: the weapon, or the props. */
function meshesOn(root: Three.Object3D, kind: RegExp): Three.Object3D[] {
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
		for (const at of [0, index.count >> 1, index.count - 1]) {
			let strongest = 0;
			for (let slot = 1; slot < 4; slot++) {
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
	for (const mesh of built.taunt.hidden) {
		mesh.visible = true;
	}
	built.taunt = null;
}

/** The time in seconds a taunt runs by: the page's own clock, not the
 * frames drawn, so on a slow machine it skips frames and still ends on
 * time. */
const clockNow = () => performance.now() / 1000;

/** Starts a taunt's clip on a merc. */
export function startTaunt(
	THREE: typeof Three,
	built: Built,
	{ clip, handsFree }: TauntClip,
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
	const hidden = [
		...meshesOn(built.root, PROP_BONE),
		...(taunt.handsFree || handsFree ? meshesOn(built.root, WEAPON_BONE) : []),
	];
	for (const mesh of hidden) {
		mesh.visible = false;
	}
	built.taunt = { action, at: now, ends: now + length, hidden, mixer };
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
