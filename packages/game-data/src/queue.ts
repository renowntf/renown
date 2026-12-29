// The lobby and the queue: what every queue endpoint answers.

import type { QueueConduct } from "./conduct";
import type { PartyRejoin } from "./party";
import type { PlaylistId } from "./playlist-ids";

/**
 * What the queue is doing for one player.
 * - `searching`: waiting for a slot on a live server.
 * - `starting`: a server is being started for the playlist.
 * - `ready`: a slot is held for the player, who can join now.
 */
export type QueueStage = "searching" | "starting" | "ready";

/**
 * Whether servers can be started on demand for a playlist.
 * - `off`: this deployment cannot start servers.
 * - `idle`: a server can be started when a player queues.
 * - `starting`: a server is on its way up.
 * - `busy`: every on-demand server is already in use.
 */
export type FleetState = "off" | "idle" | "starting" | "busy";

/** The slot the queue holds for a player on a live server. */
export interface QueueMatch {
	connectAddress: string;
	/** After this time the slot goes to the next player in the queue. */
	expiresAt: string;
	label: string;
	serverId: string;
}

export interface QueueTicket {
	/** Seconds until a starting server should be up; null when unknown. */
	etaSeconds: number | null;
	joinedAt: string;
	match: QueueMatch | null;
	/** Display names of the mercs waiting on this playlist, oldest first. */
	mercs: readonly string[];
	/**
	 * The player queued from a Renown server and is still on it: the site does
	 * not open TF2 on the match by itself. Missing from an older API.
	 */
	onServer?: boolean;
	playlistId: PlaylistId;
	/** The player's place in the playlist queue, starting at 1. */
	position: number;
	stage: QueueStage;
}

/** One playlist as the lobby shows it to every visitor. */
export interface LobbyPlaylist {
	/** Seconds until a starting server should be up; null when unknown. */
	etaSeconds: number | null;
	fleet: FleetState;
	/** Open slots across the live servers of the playlist. */
	openSlots: number;
	playlistId: PlaylistId;
	/**
	 * Servers of the pool that can run the playlist once they are free, busy
	 * ones included, and live servers on it. A player can wait for one of
	 * them. Missing from an older API.
	 */
	pool?: number;
	/** Mercs waiting in the queue, not counting those with a held slot. */
	queued: number;
	/**
	 * Live servers on the playlist, full ones included, and the empty servers
	 * of other playlists it can take over (the servers form one pool).
	 */
	servers: number;
}

export interface LobbyState {
	generatedAt: string;
	playlists: readonly LobbyPlaylist[];
}

/** The answer of every queue endpoint: the lobby and the caller's ticket. */
export interface QueueStatus {
	/**
	 * The player's standing with the queue (conduct.ts): a warning or a
	 * cooldown. Null for a visitor; missing from an older API.
	 */
	conduct?: QueueConduct | null;
	lobby: LobbyState;
	/**
	 * Set while a server holds a slot for the player because they played its
	 * last run and are not on it. Missing from an older API.
	 */
	rejoin?: PartyRejoin | null;
	ticket: QueueTicket | null;
}

/**
 * Whether a player can queue for a playlist: there is a live server to wait
 * for, a busy server of the pool that can take it over once it empties, or
 * one can be started. Otherwise a queue would never end.
 */
export function canQueue(playlist: LobbyPlaylist): boolean {
	return (
		playlist.servers > 0 || (playlist.pool ?? 0) > 0 || playlist.fleet !== "off"
	);
}
