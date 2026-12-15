// What the presence pushes (presence-push.ts) say about the merc: the game
// servers they are on now. A merc who moves from one server to another can
// be reported on the new one before the old one says they left, so a set is
// kept and the merc is in a game while it holds any server.

import type { PresenceEventData } from "@renown/game-data";

export interface PresenceState {
	/** Bumped by every push, so listeners hear a repeat too. */
	serial: number;
	/** The servers the pushes say the merc is on, sorted. */
	servers: readonly string[];
}

export const NO_PRESENCE: PresenceState = { serial: 0, servers: [] };

/** The state after one push. */
export function presenceAfter(
	state: PresenceState,
	push: PresenceEventData
): PresenceState {
	const servers = new Set(state.servers);
	if (push.inGame) {
		servers.add(push.serverId);
	} else {
		servers.delete(push.serverId);
	}
	return { serial: state.serial + 1, servers: [...servers].sort() };
}

/** The same servers, bumped: listeners ask again (a lost push, a reset). */
export function presenceBumped(state: PresenceState): PresenceState {
	return { ...state, serial: state.serial + 1 };
}

/** Whether the pushes say the merc is on a game server now. */
export function presenceInGame(state: PresenceState): boolean {
	return state.servers.length > 0;
}
