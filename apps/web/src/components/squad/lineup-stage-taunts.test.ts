// The weapon through a taunt on the lineup's stage, with the real files: each
// class's merc in his stock loadout, built by titan.tf's stage as the site
// builds him, plays every lobby taunt of his class from public/ as the stage
// plays it (tauntClips, startTaunt, endTaunt), and the weapon in his hands is
// measured against his palms all through it.
//
// A weapon left out must stay in a hand: within N_HAND of a palm at every
// moment, bonemerged onto his own skeleton. Else it must be put away for the
// whole taunt. When the taunt ends the weapon is back as he stood, once.
//
// N_HAND, 20 cm: in the weapon taunts that keep it (9 Dec 2026) the nearest
// palm is at most 16 cm off (the Medic's glove snap, for a moment) and mostly
// under 10 cm. The Soldier's Rocket Launcher, left at his shoulder by TF2's
// animation as both hands leave it, is 64 to 77 cm off: the floating
// launcher this test is here to catch.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import type * as Three from "three";

import { lineupTauntOf } from "@/components/lobby/play-taunt";
import { tauntClasses } from "@/components/lobby/taunt-classes";
import { LOBBY_TAUNTS } from "@/components/lobby/taunts";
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
	CLASS_IDS,
	catalogOf,
	GLB_TIMEOUT,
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

const N_HAND = 20;
/** Moments measured through each taunt, after it has faded in. */
const STEPS = 24;
const FADE = 0.3;

/** The classes whose own weapon taunt keeps the weapon in hand in TF2. */
const KEEPS_IN_WEAPON_TAUNT = [
	"scout",
	"pyro",
	"demoman",
	"heavy",
	"medic",
	"sniper",
	"spy",
];

/** public/, where a taunt's url ("/assets/renown/taunts/...") points. */
const PUBLIC = join(RENOWN_PUBLIC, "../..");
const { THREE } = NODE_KIT;
const clipOf = tauntClips({
	loadAsync: (url: string) => loadGlbFile(join(PUBLIC, url)),
});

function heldShown(root: Three.Object3D): Three.SkinnedMesh[] {
	const held: Three.SkinnedMesh[] = [];
	root.traverse((child) => {
		if (child.userData[HELD_MARK] && child.visible) {
			held.push(child as Three.SkinnedMesh);
		}
	});
	return held;
}

/** True when every bone the mesh rides is one of the merc's own. */
function bonemerged(root: Three.Object3D, mesh: Three.SkinnedMesh): boolean {
	return mesh.skeleton.bones.every(
		(bone) => root.getObjectById(bone.id) === bone
	);
}

/** The bones of his body that a clip pulls into the bone above them: a key at
 * 0, 0, 0 where he stands with a length between the two. The Heavy's left
 * toes went into his ankle like this in the Commending Clap. */
function collapsed(root: Three.Object3D, clip: Three.AnimationClip): string[] {
	return clip.tracks.flatMap(({ name, values }) => {
		const bone = name.endsWith(".position") ? name.slice(0, -9) : "";
		const rest = bone.startsWith("bip_") && root.getObjectByName(bone);
		if (!rest || rest.position.length() < 0.05) {
			return [];
		}
		for (let at = 0; at < values.length; at += 3) {
			if (Math.hypot(...values.slice(at, at + 3)) < 0.001) {
				return [bone];
			}
		}
		return [];
	});
}

type Merc = Awaited<ReturnType<typeof dressMerc>>;
type Found = NonNullable<Awaited<ReturnType<typeof clipOf>>>;

/** Plays one taunt on the merc and says what went wrong with the weapon. */
function tauntWrongs(
	merc: Merc,
	built: Built,
	taunt: StageTaunt & { id: string },
	found: Found
): string[] {
	const { root } = merc;
	const wrong: string[] = [];
	const pulled = collapsed(root, found.clip);
	if (pulled.length > 0) {
		wrong.push(`${taunt.id}: pulled in, ${pulled.join(", ")}`);
	}
	const standing = heldShown(root).length;
	const stand = gripOfMerc(merc, HELD_MARK);
	startTaunt(THREE, built, found, taunt, false);
	const mixer = built.taunt?.mixer as Three.AnimationMixer;
	const shown = heldShown(root);
	const cls = built.classId;
	if (
		taunt.id === "weapon" &&
		KEEPS_IN_WEAPON_TAUNT.includes(cls) &&
		shown.length === 0
	) {
		wrong.push(`${taunt.id}: put away, but TF2 keeps it in hand`);
	}
	if (shown.some((mesh) => !bonemerged(root, mesh))) {
		wrong.push(`${taunt.id}: not on the merc's own bones`);
	}
	let farthest = 0;
	for (let step = 0; step <= STEPS; step += 1) {
		mixer.setTime(FADE + ((found.clip.duration - FADE) * step) / STEPS);
		root.updateMatrixWorld(true);
		if (heldShown(root).length !== shown.length) {
			wrong.push(`${taunt.id}: shown and put away by turns`);
			break;
		}
		if (shown.length > 0) {
			const grip = gripOfMerc(merc, HELD_MARK);
			farthest = Math.max(farthest, Math.min(grip.left, grip.right));
		}
	}
	if (farthest > N_HAND) {
		wrong.push(`${taunt.id}: floats ${farthest.toFixed(0)} cm from his hands`);
	}
	endTaunt(built);
	root.updateMatrixWorld(true);
	const back = gripOfMerc(merc, HELD_MARK);
	if (
		heldShown(root).length !== standing ||
		Math.abs(back.left - stand.left) > 0.01 ||
		Math.abs(back.right - stand.right) > 0.01
	) {
		wrong.push(`${taunt.id}: not back as he stood`);
	}
	return wrong;
}

describe("the weapon through a lobby taunt (real GLBs)", () => {
	for (const cls of CLASS_IDS) {
		test(
			`${cls}: kept in a hand or put away, and back when it ends`,
			async () => {
				const outfit = mercOutfit(catalogOf(cls), []);
				const merc = await dressMerc(
					buildStageMerc,
					RENOWN_ASSETS,
					cls,
					outfit.items,
					outfit.pose as string
				);
				merc.root.updateMatrixWorld(true);
				expect(heldShown(merc.root).length).toBeGreaterThan(0);
				const built = {
					classId: cls,
					clips: [],
					holdsAsStock: true,
					root: merc.root,
					taunt: null,
				} as unknown as Built;
				const taunts = LOBBY_TAUNTS.filter((taunt) =>
					tauntClasses(taunt).includes(cls)
				).map((taunt) => ({ ...lineupTauntOf("you", taunt), id: taunt.id }));
				const found = await Promise.all(
					taunts.map((taunt) => clipOf(built, taunt))
				);
				const wrong = taunts.flatMap((taunt, at) => {
					const clip = found[at];
					return clip
						? tauntWrongs(merc, built, taunt, clip)
						: [`${taunt.id}: no clip`];
				});
				expect(wrong).toEqual([]);
			},
			GLB_TIMEOUT * 6
		);
	}
});
