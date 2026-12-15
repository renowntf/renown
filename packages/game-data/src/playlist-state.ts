// What the Play screen and the game servers ask of the playlists: the
// current and next window, and the map a server loads next.

import type { RenownAdminConfig } from "./admin-config";
import { resolveAdminConfig } from "./admin-config-resolve";
import { modifiersForMission } from "./bot-multiplier";
import { cycleItem } from "./lib/rotation-calendar";
import { isPlaylistId, type PlaylistId } from "./playlist-ids";
import type {
	PlaylistDefinition,
	PlaylistNextMap,
	PlaylistState,
} from "./playlist-types";
import { playlistWindowAt } from "./playlist-window";
import { PLAYLISTS, playlistById } from "./playlists";

/** The playlists Admin has on (all of them when none is picked). */
export function enabledPlaylists(
	config: RenownAdminConfig
): readonly PlaylistDefinition[] {
	const enabled = config.enabledPlaylistIds?.filter(isPlaylistId);
	if (!enabled || enabled.length === 0) {
		return PLAYLISTS;
	}
	return PLAYLISTS.filter((playlist) => enabled.includes(playlist.id));
}

/** A playlist's window at `date` and the one after it. */
function playlistStateAt(
	playlist: PlaylistDefinition,
	date: Date,
	config: RenownAdminConfig
): PlaylistState {
	const current = playlistWindowAt(playlist, date, config);
	const next = playlistWindowAt(playlist, new Date(current.endsAt), config);
	return { current, next, playlist };
}

/** The current and next window of every enabled playlist. */
export function getPlaylistStates(
	date: Date,
	config?: Partial<RenownAdminConfig>
): readonly PlaylistState[] {
	const resolved = resolveAdminConfig(config, date);
	return enabledPlaylists(resolved).map((playlist) =>
		playlistStateAt(playlist, date, resolved)
	);
}

export function getPlaylistState(
	playlistId: PlaylistId,
	date: Date,
	config?: Partial<RenownAdminConfig>
): PlaylistState {
	const resolved = resolveAdminConfig(config, date);
	return playlistStateAt(playlistById(playlistId), date, resolved);
}

/**
 * The map a server on `playlistId` should load after the current one. The
 * popfile is the exact match (one map can host several missions); the map id
 * is the fallback. An unknown or out-of-window map starts the window over.
 */
export function getPlaylistNextMap(
	playlistId: PlaylistId,
	date: Date,
	current: { mapId?: string | null; popfile?: string | null } = {},
	config?: Partial<RenownAdminConfig>
): PlaylistNextMap {
	const state = getPlaylistState(playlistId, date, config);
	const entries = state.current.entries;
	let index = current.popfile
		? entries.findIndex((entry) => entry.popfile === current.popfile)
		: -1;
	if (index < 0 && current.mapId) {
		index = entries.findIndex((entry) => entry.mapId === current.mapId);
	}
	const entry = cycleItem(entries, index + 1);
	const doubled = state.current.modifiers.includes("double_xp") ? 2 : 1;
	return {
		entry,
		modifiers: modifiersForMission(
			state.current.modifiers,
			entry.botMultiplier
		),
		mode: entry.mode,
		objective: state.playlist.objective,
		playlistId,
		windowEndsAt: state.current.endsAt,
		xpMultiplier: state.playlist.xpMultiplier * doubled,
	};
}
