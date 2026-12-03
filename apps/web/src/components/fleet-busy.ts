import type { PartyPlaylistId, PartyStatus } from "@renown/game-data";
import { entryPlaylistId } from "@renown/game-data";

// When the server cap (game-data fleet-cap.ts) is reached, the API reports
// the playlists that cannot start a server as `busy` in the lobby. The queue
// still takes the party and keeps its place; this says so in plain words.

/** The playlists of queue entries such as "missions:mvm_decoy.pop". */
export function entriesPlaylistIds(
	entryIds: readonly string[]
): PartyPlaylistId[] {
	return [...new Set(entryIds.flatMap((id) => entryPlaylistId(id) ?? []))];
}

/**
 * A line for the queue when every playlist the party waits on is busy and
 * none has an open slot; null otherwise. Empty `playlistIds` means any.
 */
export function fleetBusyNote(
	lobby: PartyStatus["lobby"],
	playlistIds: readonly PartyPlaylistId[],
	queued: boolean
): string | null {
	const playlists = lobby.playlists.filter(
		(playlist) =>
			playlistIds.length === 0 || playlistIds.includes(playlist.playlistId)
	);
	const busy =
		playlists.length > 0 &&
		playlists.every(
			(playlist) => playlist.fleet === "busy" && playlist.openSlots === 0
		);
	if (!busy) {
		return null;
	}
	return queued
		? "Every server is in use, so no new one starts right now. You keep your place in line."
		: "Every server is in use right now. Queue anyway: you keep your place in line until one frees up.";
}
