// The pose of the merc on the loadout stage (merc-stage-scene.ts), as he
// stands in it in the lobby: its file is loaded beside the merc, and held
// once he is dressed and framed (squad/held-pose.ts).

import type * as Three from "three";

import type { ModelFiles } from "@/lib/model-files";
import { tfCatalog } from "@/lib/tf-stage-renown/catalog";

import { type HeldPose, holdPose } from "../squad/held-pose";
import { tauntClips } from "../squad/lineup-stage-taunts";
import { posePlay } from "../squad/poses";
import { holdsAsStock } from "../squad/taunt-weapons";
import type { StageDressing } from "./merc-stage-scene";

/** Strikes the pose on a dressed merc. */
export type StrikePose = (root: Three.Object3D) => HeldPose;

/** The pose of a dressing, ready to strike; null when he only stands. */
export async function loadPose(
	THREE: typeof Three,
	files: ModelFiles,
	dressing: StageDressing | undefined,
	clips: readonly Three.AnimationClip[],
	reducedMotion: boolean
): Promise<StrikePose | null> {
	const play = posePlay(dressing?.poseId, dressing?.classId ?? "");
	if (!(dressing && play)) {
		return null;
	}
	const { classId, hold, loadout } = dressing;
	// Fetched once: the merc's build asks for it too.
	const catalog = await tfCatalog(classId).catch(() => null);
	const asStock = holdsAsStock(catalog, loadout, hold);
	// The model's own loop is animated for the stock weapon.
	if (!(play.file || asStock)) {
		return null;
	}
	const clip = await tauntClips(files)(
		{ classId, clips, holdsAsStock: asStock },
		{ clip: play.clip, file: play.file, seconds: 0 }
	);
	return clip
		? (root) => holdPose(THREE, root, clip, play, reducedMotion)
		: null;
}
