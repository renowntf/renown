// Which modifiers can not run together. A window never rolls two of one group
// (pickModifiers in playlist-pools.ts), and the plugin drops the second one if
// it is ever told both (CleanRenownModifierBits in playlist_squad_modifiers.inc
// has the same groups).

import type { ModifierId } from "./playlist-types";

/** Each group is one thing only one modifier can decide. */
export const MODIFIER_CLASH_GROUPS: readonly {
	ids: readonly ModifierId[];
	why: string;
}[] = [
	{
		ids: ["hardcore", "no_respawn", "instant_respawn"],
		why: "when a downed merc comes back",
	},
	// The only modifier today that decides the class. One that does it too, such
	// as a random class on each spawn, goes in here.
	{ ids: ["class_wars"], why: "which class a merc plays" },
	// The only modifier about crits today. A new one that adds, removes or
	// changes crits goes in here.
	{ ids: ["crits_only"], why: "which hits are crits" },
];

/** Whether two different modifiers decide the same thing. */
export function modifiersClash(first: string, second: string): boolean {
	return (
		first !== second &&
		MODIFIER_CLASH_GROUPS.some(
			({ ids }) =>
				ids.some((id) => id === first) && ids.some((id) => id === second)
		)
	);
}
