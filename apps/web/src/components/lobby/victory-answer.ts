// The victory poses of a squad as the API answers them (GET
// /api/renown/cosmetics/victory), and the taunt each merc plays for theirs.
// No React, so it can be tested on its own.

import { tauntFitsClass } from "./taunt-classes";
import { CLASS_TAUNT, type LobbyTaunt, lobbyTaunt } from "./taunts";

/** Taunt ids by Steam id; anything that is not one is left out. */
export function parseVictoryAnswer(
	answer: unknown
): ReadonlyMap<string, string> {
	const taunts =
		answer && typeof answer === "object" && "taunts" in answer
			? answer.taunts
			: null;
	return new Map(
		taunts && typeof taunts === "object"
			? Object.entries(taunts).filter(
					(entry): entry is [string, string] =>
						typeof entry[1] === "string" && lobbyTaunt(entry[1]) !== null
				)
			: []
	);
}

/** The pose of a merc who chose `tauntId`; the class's own without a choice,
 * or when the class they played cannot do it. */
export function squadVictoryTaunt(
	tauntId: string | undefined,
	classId: string | null
): LobbyTaunt {
	const taunt = lobbyTaunt(tauntId);
	return taunt && tauntFitsClass(taunt, classId) ? taunt : CLASS_TAUNT;
}
