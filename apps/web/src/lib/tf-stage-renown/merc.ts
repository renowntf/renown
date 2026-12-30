// One Renown merc built by titan.tf's stage (lib/tf-stage merc-build): the
// class model cloned, dressed in the player's TF2 loadout and stood in TF2's
// stand pose for the weapon in his hands (its anim slot), breathing. The loadout card, the
// podium and the squad lineup all build their mercs here.

import type { TfClassLoadout } from "@renown/game-data";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import type { StageKit } from "../tf-stage/kit";
import {
	type BuiltMerc,
	buildMerc,
	type MercPose,
} from "../tf-stage/merc-build";
import { mercOutfit, TF_ASSET_URL, tfCatalog, tfStances } from "./catalog";
import { heldSheen, wearHeldSheen } from "./held-sheen";
import { wearEffects, wornEffects } from "./unusual/wear";

export interface RenownMercSpec {
	classId: string;
	/** A clip the merc plays when he holds nothing to pose for (no catalog):
	 * "idle" unless asked otherwise. */
	clip?: "idle" | "proud";
	/** The loadout slot whose weapon he holds; the stage's pick if not set. */
	hold?: string;
	loadout: TfClassLoadout;
	/** Items left unpainted, for a merc drawn as a flat shadow. */
	paintless?: boolean;
}

export interface RenownMercInput {
	/** The class model as loaded; the merc is a clone of it. */
	gltf: GLTF;
	kit: StageKit;
	/** Loads one item model. */
	load: (url: string) => Promise<GLTF>;
	reducedMotion: boolean;
	spec: RenownMercSpec;
}

/**
 * Builds the merc. Without the class's catalog he wears nothing and plays
 * his clip; without its stand poses (or one for the held weapon's slot) the
 * stage plays his idle with the weapon put away, never a weapon held in
 * another slot's pose.
 */
export async function buildRenownMerc({
	gltf,
	kit,
	load,
	reducedMotion,
	spec,
}: RenownMercInput): Promise<BuiltMerc> {
	const [catalog, stances] = await Promise.all([
		tfCatalog(spec.classId).catch(() => null),
		tfStances(spec.classId).catch(() => null),
	]);
	const outfit = catalog
		? mercOutfit(catalog, spec.loadout, {
				hold: spec.hold,
				paintless: spec.paintless,
			})
		: { held: undefined, items: [], pose: undefined };
	// The stand pose of the weapon in his hands: its anim slot from the
	// catalog (the Demoman's Grenade Launcher stands in "secondary").
	const pose: MercPose = outfit.pose ?? spec.clip ?? "idle";
	const merc = await buildMerc({
		base: TF_ASSET_URL,
		gltf,
		items: outfit.items,
		kit,
		load,
		pose,
		reducedMotion,
		// Mercs are RED: the models' own skin.
		skin: null,
		stances,
	});
	if (catalog && !spec.paintless) {
		// The killstreak sheen on the weapon in his hands (held-sheen.ts).
		const sheen = heldSheen(catalog, spec.loadout, outfit.held);
		wearHeldSheen(kit.THREE, merc.root, sheen, reducedMotion);
		// The Unusual effects of his hats (unusual/wear.ts) come when their files
		// are here; he does not wait for them.
		const effects = wornEffects(catalog, spec.loadout);
		wearEffects(kit.THREE, merc, effects, reducedMotion).catch(console.warn);
	}
	return merc;
}
