// Server types: what a Renown game server runs. Every server can run every
// type, and matchmaking decides which (docs/internal/lobby-and-queue.md, "One
// pool"). A type is a playlist, or Attack on Teufort: AOT missions on normal
// TF2 maps, off every playlist, that anyone walks in to.

import {
	isPlaylistId,
	PLAYLIST_ID_ORDER,
	type PlaylistId,
} from "./playlist-ids";
import { playlistById } from "./playlists";

/** Attack on Teufort as a server type. */
export const AOT_SERVER_TYPE = "aot";

export type ServerTypeId = PlaylistId | typeof AOT_SERVER_TYPE;

/** Every server type, in the plugin's order: the playlists, then AOT. */
export const SERVER_TYPE_ORDER: readonly ServerTypeId[] = [
	...PLAYLIST_ID_ORDER,
	AOT_SERVER_TYPE,
];

/**
 * The player slots every Renown server launches with (+maxplayers), enough
 * for the biggest type. A server reports its own (`slots` in the heartbeat).
 */
export const SERVER_SLOTS = 64;

/** TF2's robots at once in Mann vs. Machine (tf_mvm_max_invaders). */
const MVM_ROBOTS = 22;
/** An Expedition's most robots at once (renown_expedition_robot_cap). */
const EXPEDITION_ROBOTS = 24;
/** Invasion: robot players (sm_bwree_max_invaders) and RED Defender Bots. */
const INVASION_ROBOTS = 32;
const INVASION_DEFENDER_BOTS = 6;
/** Free slots the plugin keeps for joins and SourceTV. */
const SPARE_SLOTS = 2;
/** AOT runs the stock team of 6 mercs. */
const AOT_SEATS = 6;

export interface ServerTypeDefinition {
	id: ServerTypeId;
	/** The name in the server browser: "Renown | <label> | <region>". */
	label: string;
	/** The mercs it seats at most (Big Squad included). */
	seats: number;
	/**
	 * The player slots it needs: mercs, robots and bots together. A server
	 * with fewer is never ordered into it.
	 */
	slots: number;
	/**
	 * Players walk in from the server browser, with no queue: a drop-in
	 * playlist, and AOT. While servers are spare, each keeps one server.
	 */
	walkIn: boolean;
}

function playlistType(id: PlaylistId): ServerTypeDefinition {
	const playlist = playlistById(id);
	let robots = MVM_ROBOTS;
	if (playlist.objective === "invasion") {
		robots = INVASION_ROBOTS + INVASION_DEFENDER_BOTS;
	} else if (playlist.mode === "expedition") {
		robots = EXPEDITION_ROBOTS;
	}
	return {
		id,
		label: playlist.label,
		seats: playlist.maxPlayers,
		slots: playlist.maxPlayers + robots + SPARE_SLOTS,
		walkIn: playlist.dropIn === true,
	};
}

export const SERVER_TYPES: readonly ServerTypeDefinition[] = [
	...PLAYLIST_ID_ORDER.map(playlistType),
	{
		id: AOT_SERVER_TYPE,
		label: "Attack on Teufort",
		seats: AOT_SEATS,
		slots: AOT_SEATS + MVM_ROBOTS + SPARE_SLOTS,
		walkIn: true,
	},
];

export function isServerTypeId(value: unknown): value is ServerTypeId {
	return value === AOT_SERVER_TYPE || isPlaylistId(value);
}

export function serverTypeById(id: ServerTypeId): ServerTypeDefinition {
	const type = SERVER_TYPES.find((entry) => entry.id === id);
	if (!type) {
		throw new Error(`Unknown server type ${id}`);
	}
	return type;
}

/** The types players walk in to, in SERVER_TYPE_ORDER. */
export const WALK_IN_SERVER_TYPES: readonly ServerTypeId[] =
	SERVER_TYPES.filter((type) => type.walkIn).map((type) => type.id);
