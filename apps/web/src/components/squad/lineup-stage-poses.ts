// The poses of the mercs on the lineup's stage (lineup-stage.ts): each merc
// stands in the pose they equipped, in the lobby and on the end screen.
//
// A pose is no part of how a merc is built, so changing it rebuilds nobody.
// A taunt plays over the pose and ends back in it. A pose whose file lands
// while a taunt plays waits for the taunt to end.
//
// No React and no markup here.

import type * as Three from "three";

import { type HeldPose, holdPose } from "./held-pose";
import type { Built } from "./lineup-stage-kit";
import {
	endTaunt,
	type StageTaunt,
	type TauntClip,
} from "./lineup-stage-taunts";
import { type PosePlay, posePlay } from "./poses";

/** How long the lineup waits for a pose's file before it stands without. */
const POSE_WAIT_MS = 1500;

export interface StagePoses {
	/** Shows the weapon a pose put away, for a taunt that keeps it in hand. */
	showWeapon: (built: Built) => void;
	/** Moves a merc's pose on; false when he is in none and only breathes. */
	step: (built: Built, delta: number) => boolean;
	/** Puts a merc in the pose of his look, or back in his stand pose. */
	wear: (built: Built, poseId: string | undefined) => Promise<Built>;
}

interface Worn {
	held: HeldPose | null;
	poseId: string;
	ready: { clip: TauntClip; play: PosePlay } | null;
}

export function stagePoses({
	THREE,
	clipOf,
	reducedMotion,
	release,
	requestDraw,
}: {
	clipOf: (built: Built, taunt: StageTaunt) => Promise<TauntClip | null>;
	reducedMotion: boolean;
	/** Takes a turned head off before the bones are noted. */
	release: (list: Iterable<Built>) => void;
	requestDraw: () => void;
	THREE: typeof Three;
}): StagePoses {
	const worn = new WeakMap<Built, Worn>();

	function hold(built: Built, state: Worn) {
		if (state.ready) {
			const { clip, play } = state.ready;
			state.held = holdPose(THREE, built.root, clip, play, reducedMotion);
		}
	}

	async function load(built: Built, state: Worn, play: PosePlay) {
		const clip = await clipOf(built, {
			clip: play.clip,
			file: play.file,
			seconds: 0,
		});
		// He may have changed his pose while the file loaded.
		if (!clip || worn.get(built) !== state) {
			return;
		}
		state.ready = { clip, play };
		if (!built.taunt) {
			release([built]);
			hold(built, state);
			requestDraw();
		}
	}

	return {
		showWeapon: (built) => worn.get(built)?.held?.showWeapon(),
		step(built, delta) {
			const state = worn.get(built);
			if (!state?.ready) {
				return false;
			}
			if (state.held) {
				state.held.step(delta);
			} else {
				hold(built, state);
			}
			return true;
		},
		async wear(built, poseId = "") {
			const before = worn.get(built);
			if ((before?.poseId ?? "") === poseId) {
				return built;
			}
			if (before?.held) {
				release([built]);
				endTaunt(built);
				before.held.stop();
				requestDraw();
			}
			const state: Worn = { held: null, poseId, ready: null };
			worn.set(built, state);
			const play = posePlay(poseId, built.classId);
			// The model's own loop is animated for the stock weapon.
			if (play && (play.file || built.holdsAsStock)) {
				await Promise.race([
					load(built, state, play),
					new Promise((done) => setTimeout(done, POSE_WAIT_MS)),
				]);
			}
			return built;
		},
	};
}
