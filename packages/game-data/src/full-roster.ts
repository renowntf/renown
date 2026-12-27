// The Full Roster: the mission a plain Expedition plays on an MvM map. The
// plugin writes it at map start (exp_roster.inc), with every robot of the
// Collector Book but the Tank, in place of the stock mission the rotation picked.

import type { PlaylistEntry } from "./playlist-types";

/** Its name, as the site and the server log write it. */
export const FULL_ROSTER_LABEL = "Full Roster";

/**
 * True when the entry plays the Full Roster. Attack on Teufort maps keep
 * their routes, and Raid, Escort and the others name their own goal. An older
 * API sends no objective.
 */
export function isFullRosterEntry(
	entry: Pick<PlaylistEntry, "aotRouteId" | "mode"> & {
		objective?: PlaylistEntry["objective"];
	}
): boolean {
	return (
		entry.mode === "expedition" &&
		!entry.aotRouteId &&
		(entry.objective ?? "none") === "none"
	);
}
