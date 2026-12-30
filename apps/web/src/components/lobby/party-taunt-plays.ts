// What a taunt heard from the party does here (use-party-taunts.ts): which
// mercs play it, and whether your merc can join it. No React, so it can be
// tested on its own.

import type { PartyTauntEvent } from "@renown/game-data";

import { tauntFitsClass } from "./taunt-classes";
import { type LobbyTaunt, lobbyTaunt } from "./taunts";

export interface HeardTaunt {
	/** True when your merc can join it: a partner taunt just started. */
	joinable: boolean;
	/** Who plays it, from its start, by their Steam ids: the merc who started
	 * it, and the one who joined. */
	mercs: readonly [starter: string, joiner?: string];
	taunt: LobbyTaunt;
}

/**
 * A member's taunt as it plays here, or null when there is nothing to play.
 * Your own taunt already plays on this page, so it is heard only when
 * somebody joins it: then both start it together.
 */
export function heardTaunt(
	event: PartyTauntEvent,
	you: { classId: string | null; steamId: string }
): HeardTaunt | null {
	const taunt = lobbyTaunt(event.tauntId);
	if (!taunt || event.steamId === you.steamId) {
		return null;
	}
	return {
		joinable:
			!event.with &&
			taunt.reach === "partner" &&
			tauntFitsClass(taunt, you.classId),
		mercs: event.with ? [event.with, event.steamId] : [event.steamId],
		taunt,
	};
}
