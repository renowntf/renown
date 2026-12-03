// The live game servers the portal lists.

import type { GameModeId } from "./modes";
import type { PlaylistId } from "./playlist-ids";

export interface ActivityServer {
	connectAddress: string | null;
	id: string;
	/**
	 * Set while the server is in a run already in progress: the wave in play
	 * and the run's waves (0 when endless). Missing from an older API.
	 */
	inProgress?: { wave: number; waves: number } | null;
	label: string;
	mapId: string;
	maxPlayers: number;
	members: readonly { displayName: string; status: string }[];
	mission: string;
	mode: GameModeId;
	/** The playlist the server runs; absent on servers older than playlists. */
	playlistId?: PlaylistId;
	players: number;
	/** The Alchemy location id the server runs in, for the player's ping. */
	location?: string | null;
	/** An HTTPS URL on the game host that answers 204, for an exact ping. */
	pingUrl?: string | null;
	/** Expeditions: robots at once right now. Missing elsewhere. */
	robotsAtOnce?: number | null;
	status: "live" | "starting" | "quiet";
	/** Expeditions: the server's threat (expeditions.ts). Missing elsewhere. */
	threat?: number | null;
}

export const DEFAULT_ACTIVITY: readonly ActivityServer[] = [];
