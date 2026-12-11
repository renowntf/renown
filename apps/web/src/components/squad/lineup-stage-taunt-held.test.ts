// Every weapon a merc can hold, through his class's weapon taunt on the
// lineup's stage, with the real files: built by titan.tf's stage as the site
// builds him, the weapon taunt played as the stage plays it (tauntClips,
// startTaunt), and the weapon in his hands measured against his palms.
//
// weapon.glb is animated for the stock weapon. A weapon held in the stock
// pose stays within N_HAND of a palm all through it (the Grenade Launchers,
// Miniguns, Sniper Rifles, Revolvers); one held in another pose (a melee, a
// lunchbox, the Shortstop, a Demoknight's sword) floated up to 57 cm off his
// hands until 11 Dec 2026, and is now put away for the taunt. Each weapon
// left out must be in a hand; one put away is not measured.
//
// The weapons whose GLBs are in the repo (public/assets/renown/tf/models),
// unstyled: about 470 on 11 Dec 2026.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import type * as Three from "three";

import { HELD_MARK } from "@/lib/tf-stage/dress";
import { buildMerc as buildStageMerc } from "@/lib/tf-stage/merc-build";
import { mercOutfit } from "@/lib/tf-stage-renown/catalog";
import {
	dressMerc,
	gripOfMerc,
	loadGlbFile,
	NODE_KIT,
} from "@/lib/tf-stage-renown/grip";
import {
	heldLabel,
	heldPairs,
	heldServed,
} from "@/lib/tf-stage-renown/held-matrix";
import {
	CLASS_IDS,
	catalogOf,
	RENOWN_ASSETS,
	RENOWN_PUBLIC,
} from "@/lib/tf-stage-renown/real-assets";

import type { Built } from "./lineup-stage-kit";
import {
	endTaunt,
	type StageTaunt,
	startTaunt,
	tauntClips,
} from "./lineup-stage-taunts";
import { WEAPON_TAUNT } from "./taunt-weapons";

/** As lineup-stage-taunts.test.ts: the stock weapons stay within 16 cm. */
const N_HAND = 20;
const STEPS = 24;
const FADE = 0.3;
/** One class's weapons, built and played one at a time. */
const CLASS_TIMEOUT = 10 * 60_000;

const PUBLIC = join(RENOWN_PUBLIC, "../..");
const { THREE } = NODE_KIT;
const clipOf = tauntClips({
	loadAsync: (url: string) => loadGlbFile(join(PUBLIC, url)),
});
const WEAPON: StageTaunt = {
	file: "/assets/renown/taunts/{class}/weapon.glb",
	seconds: 0,
};

function heldShown(root: Three.Object3D): number {
	let shown = 0;
	root.traverse((child) => {
		if (child.userData[HELD_MARK] && child.visible) {
			shown += 1;
		}
	});
	return shown;
}

describe("every held weapon through the weapon taunt (real GLBs)", () => {
	for (const cls of CLASS_IDS) {
		test(
			`${cls}: each weapon kept in a hand or put away`,
			async () => {
				const catalog = catalogOf(cls);
				const stockPose = mercOutfit(catalog, []).pose;
				const pairs = heldPairs(catalog).filter(
					(pair) => pair.style === undefined && heldServed(RENOWN_ASSETS, pair)
				);
				expect(pairs.length).toBeGreaterThan(5);
				const gltf = await loadGlbFile(
					join(RENOWN_ASSETS.classes, `${cls}.glb`)
				);
				const wrong: string[] = [];
				let kept = 0;
				for (const pair of pairs) {
					// biome-ignore lint/performance/noAwaitInLoops: one merc at a time
					const merc = await dressMerc(
						buildStageMerc,
						RENOWN_ASSETS,
						cls,
						pair.items,
						pair.pose,
						gltf
					);
					const built = {
						classId: cls,
						clips: [],
						holdsAsStock: pair.pose === stockPose,
						root: merc.root,
						taunt: null,
					} as unknown as Built;
					const found = await clipOf(built, WEAPON);
					if (!found) {
						merc.release();
						wrong.push(`${heldLabel(pair)}: no weapon taunt`);
						break;
					}
					startTaunt(THREE, built, found, WEAPON, false);
					const mixer = built.taunt?.mixer as Three.AnimationMixer;
					const shown = heldShown(merc.root) > 0;
					let farthest = 0;
					for (let step = 0; shown && step <= STEPS; step += 1) {
						mixer.setTime(FADE + ((found.clip.duration - FADE) * step) / STEPS);
						merc.root.updateMatrixWorld(true);
						const grip = gripOfMerc(merc, HELD_MARK);
						farthest = Math.max(farthest, Math.min(grip.left, grip.right));
					}
					endTaunt(built);
					merc.release();
					if (shown) {
						kept += 1;
					}
					if (farthest > N_HAND) {
						wrong.push(
							`${heldLabel(pair)}: floats ${farthest.toFixed(0)} cm from his hands`
						);
					}
					if (
						!shown &&
						pair.pose === stockPose &&
						WEAPON_TAUNT[cls].hand !== null
					) {
						wrong.push(
							`${heldLabel(pair)}: put away, but held as the stock one`
						);
					}
				}
				expect(wrong).toEqual([]);
				expect(kept > 0).toBe(WEAPON_TAUNT[cls].hand !== null);
			},
			CLASS_TIMEOUT
		);
	}
});
