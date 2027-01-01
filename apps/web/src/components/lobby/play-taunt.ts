// Plays a taunt of the lobby's list on a merc of the squad lineup.

import { isTouchTaunt } from "@renown/game-data";

import type { PairHalves } from "../squad/lineup-stage-pairs";
import { type LineupTaunt, playLineupTaunt } from "../squad/lineup-taunt";
import type { LobbyTaunt } from "./taunts";

const GLB = /\.glb$/;

/** The model of a taunt's prop, beside its animation. */
export function propOf(taunt: LobbyTaunt): string | undefined {
	return taunt.prop ? taunt.file.replace(GLB, "-prop.glb") : undefined;
}

/** A taunt as the lineup plays it, on the merc with this key. */
export function lineupTauntOf(mercKey: string, taunt: LobbyTaunt): LineupTaunt {
	return {
		file: taunt.file,
		loops: taunt.loops,
		mercKey,
		prop: propOf(taunt),
		seconds: taunt.seconds,
	};
}

/** Plays a taunt on a merc on screen, by the merc's key in the lineup. */
export function playLobbyTaunt(mercKey: string, taunt: LobbyTaunt) {
	playLineupTaunt(lineupTauntOf(mercKey, taunt));
}

/** The two halves of a partner taunt as the stage plays them; null for one
 * that has no files for them. */
export function halvesOf(taunt: LobbyTaunt): PairHalves | null {
	const half = (side: "joiner" | "starter") => ({
		file: taunt.file.replace(GLB, `-${side}.glb`),
		seconds: 0,
	});
	return taunt.halves
		? {
				apart: taunt.halves.apart,
				joiner: half("joiner"),
				starter: half("starter"),
			}
		: null;
}

/** Plays a partner taunt that was joined: face to face when the two touch in
 * it, else on both mercs where they stand (the Conga). */
export function playJoinedTaunt(
	starter: string,
	joiner: string,
	taunt: LobbyTaunt
) {
	if (isTouchTaunt(taunt.id)) {
		playLineupTaunt({
			...lineupTauntOf(starter, taunt),
			partner: { halves: halvesOf(taunt), mercKey: joiner },
		});
		return;
	}
	playLobbyTaunt(starter, taunt);
	playLobbyTaunt(joiner, taunt);
}
