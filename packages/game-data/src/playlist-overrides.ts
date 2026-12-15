// Staff edits to one playlist window (admin rotation page): the window's
// missions in the order staff set, in place of its own picks. An edit is
// keyed by playlist and window key, so it only ever touches the window it
// was made for, and it holds whole entries, so a later change to the map
// pool no longer moves a window staff pinned.

import type { PlaylistId } from "./playlist-ids";
import type { PlaylistEntry } from "./playlist-types";

export interface PlaylistOverride {
	editedAt: string;
	/** The staff member's name. */
	editedBy: string;
	/** The window's missions in order, without a Bot Multiplier: the window
	 * rolls that itself (playlist-window.ts). */
	entries: readonly PlaylistEntry[];
}

/** Edits by playlistOverrideKey. */
export type PlaylistOverrides = Readonly<Record<string, PlaylistOverride>>;

/** The key of one window's edit: "missions@2026-W51". */
export function playlistOverrideKey(
	playlistId: PlaylistId,
	windowKey: string
): string {
	return `${playlistId}@${windowKey}`;
}

/** An entry as an edit keeps it: without the window's Bot Multiplier. */
export function overrideEntry(entry: PlaylistEntry): PlaylistEntry {
	const { botMultiplier: _rolled, ...rest } = entry;
	return rest;
}
