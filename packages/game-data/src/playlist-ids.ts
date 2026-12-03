// Playlist ids and the objective a playlist adds on top of its mode. Other
// modules check ids here without importing index.ts at run time. Keep this
// file the same in both worktrees.

/** Every playlist, in the plugin's order. */
export const PLAYLIST_ID_ORDER = [
	"missions",
	"expeditions",
	"blitz",
	"elite",
	"raid",
	"escort",
	"invasion",
	"gauntlet",
] as const;

export type PlaylistId = (typeof PLAYLIST_ID_ORDER)[number];

/**
 * The timed team objective a playlist adds: "raid" captures control points in
 * order, "escort" walks the Civilian to its drop points, "invasion" plays the
 * mission as the robots (invasion-playlist.ts), "gauntlet" is the squad's
 * roguelike run with perk picks and Spare Parts (gauntlet.ts). An older API
 * without the field means "none".
 */
export type PlaylistObjective =
	| "none"
	| "raid"
	| "escort"
	| "invasion"
	| "gauntlet";

export function isPlaylistId(value: unknown): value is PlaylistId {
	return (
		typeof value === "string" &&
		(PLAYLIST_ID_ORDER as readonly string[]).includes(value)
	);
}
