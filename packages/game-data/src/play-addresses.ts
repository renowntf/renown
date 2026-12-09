// The Play addresses. Play is the lobby (the home screen, with the mission
// picker as a dialog over it); /play and /play/<playlist> open it with that
// playlist chosen. Every link to Play (the site, notifications, chat, emails
// and Discord) is built here, so none can point at a screen that is gone.

import type { PlaylistId } from "./playlist-ids";

/** Play: the lobby with the default playlist chosen. */
export const PLAY_PATH = "/play";

/** The playlist /play chooses. */
export const DEFAULT_PLAYLIST_ID: PlaylistId = "missions";

/** A playlist's own page: the lobby with it chosen. Every playlist has one,
 * the default one included. */
export function playlistPage(id: PlaylistId): string {
	return `${PLAY_PATH}/${id}`;
}

/** The address the lobby shows for a playlist: /play for the default one. */
export function playlistPath(id: PlaylistId): string {
	return id === DEFAULT_PLAYLIST_ID ? PLAY_PATH : playlistPage(id);
}
