// Taunts of some classes only: which classes a taunt is for, whether a merc's
// class can play it, and the words for it in the shop.

import { TF_CLASS_IDS, type TfClassId } from "@renown/game-data";

import { tfClassOf } from "../tf-class";
import { type LobbyTaunt, TAUNT_REACH_LABELS } from "./taunts";

/** The classes a taunt has its file for: its own, else all nine. */
export function tauntClasses(taunt: LobbyTaunt): readonly TfClassId[] {
	return taunt.classes ?? TF_CLASS_IDS;
}

/**
 * True when a merc of this class can play the taunt. The class comes as the
 * lineup has it, in any spelling ("Heavy", "heavyweapons"). With no class,
 * or one we do not know, nothing is held back: the answer is true.
 */
export function tauntFitsClass(
	taunt: LobbyTaunt,
	classId: string | null | undefined
): boolean {
	if (!taunt.classes) {
		return true;
	}
	const known = tfClassOf(classId);
	return known === null || taunt.classes.includes(known);
}

/** A class id as TF2 writes the class: "heavy" is "Heavy". */
function className(classId: TfClassId): string {
	return `${classId.charAt(0).toUpperCase()}${classId.slice(1)}`;
}

/** Words in a row: "Heavy", "Heavy and Medic", "Heavy, Medic and Spy". */
function inARow(words: readonly string[]): string {
	const last = words.at(-1) ?? "";
	return words.length > 1
		? `${words.slice(0, -1).join(", ")} and ${last}`
		: last;
}

/** A taunt's tag in the shop: "Heavy only" for a taunt of one class, else
 * what its reach says. */
export function tauntReachLabel(taunt: LobbyTaunt): string {
	return taunt.classes
		? `${inARow(taunt.classes.map(className))} only`
		: TAUNT_REACH_LABELS[taunt.reach];
}

/** Who a taunt of some classes is for, to put in a sentence: "the Heavy".
 * Null for a taunt of every class. */
export function tauntClassNames(taunt: LobbyTaunt): string | null {
	return taunt.classes
		? inARow(taunt.classes.map((classId) => `the ${className(classId)}`))
		: null;
}

/** One short sentence for a merc whose class cannot play the taunt. Null
 * for a taunt of every class. */
export function tauntClassLine(taunt: LobbyTaunt): string | null {
	const who = tauntClassNames(taunt);
	return who ? `Only ${who} can play this one.` : null;
}
