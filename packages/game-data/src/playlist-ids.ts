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
	"civilian",
	"fort",
] as const;

export type PlaylistId = (typeof PLAYLIST_ID_ORDER)[number];

/**
 * The timed team objective a playlist adds: "raid" captures control points in
 * order, "escort" walks the Civilian to its drop points, "gauntlet" is the squad's
 * roguelike run with perk picks and Spare Parts (gauntlet.ts), "civilian"
 * keeps three Engineers alive until the clock runs out, "fort" keeps the fort
 * at the hatch standing until then. An older API without the field means
 * "none".
 */
export type PlaylistObjective =
	| "none"
	| "raid"
	| "escort"
	| "gauntlet"
	| "civilian"
	| "fort";

export function isPlaylistId(value: unknown): value is PlaylistId {
	return (
		typeof value === "string" &&
		(PLAYLIST_ID_ORDER as readonly string[]).includes(value)
	);
}
