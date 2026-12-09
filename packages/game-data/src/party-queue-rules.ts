// What one queue request may name, for the API's check and the site's
// picker alike: which entry ids are real (any playlist of PLAYLISTS) and how
// many one request can hold (every entry the picker can show at once). Also
// the words a player reads when the API refuses a party request.

import { PLAYLIST_MAX_ENTRIES } from "./playlist-sizes";
import { PLAYLIST_IDS, PLAYLISTS } from "./playlists";

/**
 * A playlist entry id the queue takes, for example
 * `missions:mvm_decoy_advanced.pop` or `raid:mvm_mannhattan`: a playlist of
 * PLAYLISTS, a colon, and a popfile name.
 */
export const QUEUE_ENTRY_ID_PATTERN = new RegExp(
	`^(?:${PLAYLIST_IDS.join("|")}):[A-Za-z0-9_.+-]{1,96}$`
);

export function isQueueEntryId(value: unknown): value is string {
	return typeof value === "string" && QUEUE_ENTRY_ID_PATTERN.test(value);
}

/**
 * Missions one queue request can name: every entry of every playlist's
 * fullest window, which is all the picker can show at once. "Queue all" on
 * every playlist in a row stays inside it, so a real pick is never refused
 * for its size; the cap only stops a made-up request.
 */
export const QUEUE_MAX_ENTRIES = PLAYLISTS.reduce(
	(total, playlist) => total + PLAYLIST_MAX_ENTRIES[playlist.id],
	0
);

/** The answer to a pick that names a mission the queue does not know. */
export const QUEUE_PICK_REFUSED =
	"The queue could not take one of the picked missions. Reload the page to get the current missions, then pick again.";

/** The answer to a pick of more than QUEUE_MAX_ENTRIES missions. */
export const QUEUE_PICK_TOO_MANY = `A queue can name at most ${QUEUE_MAX_ENTRIES} missions. Untick some, or clear the picks to queue for any mission.`;

/** The answer to a ping report the API cannot read. */
export const QUEUE_PINGS_REFUSED =
	"Your ping to the server regions could not be read. Reload the page, then queue again.";

/** The answer to any other party request the API cannot read. */
export const PARTY_REQUEST_REFUSED =
	"The party desk could not read that request. Reload the page, then try again.";

/** The site's words when a pick would go past QUEUE_MAX_ENTRIES. */
export function queueCapText(left: number): string {
	return `A queue can name at most ${QUEUE_MAX_ENTRIES} missions, so ${left} ${left === 1 ? "was" : "were"} not added. Untick some first.`;
}
