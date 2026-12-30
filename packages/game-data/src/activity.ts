// The live game servers the portal lists.

import type { AotSide } from "./aot-routes";
import type { GameModeId } from "./modes";
import type { PlaylistId } from "./playlist-ids";
import type { ServerTypeId } from "./server-types";

export interface ActivityServer {
	/** The side of the AOT mission as the game server reported it; null or
	 * missing on an MvM map or from an older server (aot-mission-side.ts). */
	aotSide?: AotSide | null;
	connectAddress: string | null;
	/**
	 * Slots the server holds for mercs who dropped out: it turns anyone else
	 * away from them. Missing when it holds none, or from an older API.
	 */
	heldSlots?: number;
	id: string;
	/**
	 * Set while the server is in a run already in progress: the wave in play
	 * and the run's waves (0 when endless). Missing from an older API.
	 */
	inProgress?: { wave: number; waves: number } | null;
	label: string;
	/** The Alchemy location id the server runs in, for the player's ping. */
	location?: string | null;
	mapId: string;
	maxPlayers: number;
	members: readonly { displayName: string; status: string }[];
	mission: string;
	mode: GameModeId;
	/** An HTTPS URL on the game host that answers 204, for an exact ping. */
	pingUrl?: string | null;
	players: number;
	/** The playlist the server runs; absent on servers older than playlists. */
	playlistId?: PlaylistId;
	/**
	 * What the server runs now, as the pool moved it: a playlist, or "aot"
	 * for Attack on Teufort (server-types.ts). Missing from an older API.
	 */
	serverType?: ServerTypeId;
	status: "live" | "starting" | "quiet";
}

/** The status of a server in a run: the only one Right now counts. */
export const LIVE_STATUS = "live" satisfies ActivityServer["status"];

/** True for a server in a run now: a row of Right now. A server starting up
 *  or quiet with nobody on it is not one. */
export function isLiveServer(server: Pick<ActivityServer, "status">): boolean {
	return server.status === LIVE_STATUS;
}

const whole = (value: number) => Math.max(0, Math.trunc(value));

/** The slots anyone can take: not played on, and not held for a merc who
 *  dropped out or whom the queue sent there. */
export function openServerSlots(
	server: Pick<ActivityServer, "heldSlots" | "maxPlayers" | "players">
): number {
	return whole(
		whole(server.maxPlayers) -
			whole(server.players) -
			whole(server.heldSlots ?? 0)
	);
}

export const DEFAULT_ACTIVITY: readonly ActivityServer[] = [];
