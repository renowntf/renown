// TF2 class ids from whatever the API or the game sends.

import { TF_CLASS_IDS, type TfClassId } from "@renown/game-data";

/** Short and older names the game uses for a class. */
const CLASS_ALIASES: Readonly<Record<string, TfClassId>> = {
	demo: "demoman",
	engie: "engineer",
	heavyweapons: "heavy",
	hwg: "heavy",
};

/**
 * A TF2 class id from whatever the API or the game sends (`Demoman`,
 * `demo`, `heavy`), or null for anything else.
 */
export function tfClassOf(value: unknown): TfClassId | null {
	if (typeof value !== "string") {
		return null;
	}
	const id = value.trim().toLowerCase();
	return (
		TF_CLASS_IDS.find((candidate) => candidate === id) ??
		CLASS_ALIASES[id] ??
		null
	);
}
