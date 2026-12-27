// Which playlists a game server can be sent to. A new plugin build loads at the
// server's next map change, so for a while a server can run a plugin that has
// never heard of the newest playlists: it drops the order to change to one, and
// the squad waiting for it would never get its server. Every build since
// issues #185 and #188 names the playlists it runs in its heartbeat
// (heartbeat.inc). The ones below came with that build, so a server that does
// not name them never gets them (server-pool.ts). modifier-support.ts does the
// same for modifiers.

import type { PlaylistId } from "./playlist-ids";
import type { ServerTypeId } from "./server-types";

/** Playlists a server must name before it is sent to them. A new playlist
 * goes in here; every older one runs on every plugin build. */
export const NAMED_BY_SERVER_PLAYLISTS: readonly PlaylistId[] = [
	"civilian",
	"fort",
];

/**
 * Whether a server can run this type. `runsCsv` is the list the server sent
 * ("missions,expeditions,..."), undefined from an older plugin.
 */
export function serverRunsPlaylist(
	type: ServerTypeId,
	runsCsv: string | undefined
): boolean {
	return (
		!NAMED_BY_SERVER_PLAYLISTS.some((id) => id === type) ||
		(runsCsv ?? "").split(",").includes(type)
	);
}
