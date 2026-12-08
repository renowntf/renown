"use client";

// Which weapon the merc on the Loadout holds, as in titan.tf's TF2 builder
// and TF2's own loadout preview: the primary unless the player picks another
// weapon box's Hold. Each class keeps its own pick while the page is open.
// The merc stands in TF2's stand pose for the held weapon's slot.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import { useState } from "react";

import {
	type ClassCatalog,
	canHold,
	mercOutfit,
} from "@/lib/tf-stage-renown/catalog";

/** A weapon box's Hold button: shown only for a weapon the merc can hold. */
export interface HoldControl {
	inHand: boolean;
	onHold: () => void;
}

export function useHeldWeapon(
	classId: TfClassId,
	catalog: ClassCatalog | null,
	loadout: TfClassLoadout
) {
	const [picks, setPicks] = useState<Partial<Record<TfClassId, string>>>({});
	const hold = picks[classId];
	/** The slot in his hands now: the pick, or the stage's own choice. */
	const inHand = catalog ? mercOutfit(catalog, loadout, { hold }).held : hold;
	return {
		/** The slot the merc stage is asked to hold; undefined for its pick. */
		hold,
		/** The Hold button of a weapon box, or undefined when the merc cannot
		 * hold that box's weapon (a worn one, or no catalog yet). */
		holdControl(slot: string): HoldControl | undefined {
			if (!(catalog && canHold(catalog, loadout, slot))) {
				return;
			}
			return {
				inHand: inHand === slot,
				onHold: () => setPicks((now) => ({ ...now, [classId]: slot })),
			};
		},
	};
}
