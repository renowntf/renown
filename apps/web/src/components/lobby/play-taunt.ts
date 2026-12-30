// Plays a taunt of the lobby's list on a merc of the squad lineup.

import { type LineupTaunt, playLineupTaunt } from "../squad/lineup-taunt";
import type { LobbyTaunt } from "./taunts";

/** A taunt as the lineup plays it, on the merc with this key. */
export function lineupTauntOf(mercKey: string, taunt: LobbyTaunt): LineupTaunt {
	return {
		file: taunt.file,
		loops: taunt.loops,
		mercKey,
		seconds: taunt.seconds,
	};
}

/** Plays a taunt on a merc on screen, by the merc's key in the lineup. */
export function playLobbyTaunt(mercKey: string, taunt: LobbyTaunt) {
	playLineupTaunt(lineupTauntOf(mercKey, taunt));
}
