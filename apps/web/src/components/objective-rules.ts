// What the Raid, Escort, Civilian, Defend the Fort and Gauntlet objectives add
// to a mission on the Play screen: its objective and the short fact the mission
// board and the order sheet show for it. The words come from the playlist's own rules in
// @renown/game-data. Pure, no markup.

import type { PlaylistEntry, PlaylistObjective } from "@renown/game-data";
import {
	CIVILIAN_ENGINEERS,
	ESCORT_LEGS,
	GAUNTLET_SPARE_PARTS,
	HOLD_OUT_MINUTES,
	RAID_POINTS,
} from "@renown/game-data";

/** The entry's objective; "none" when an older API sends no field. */
export function entryObjective(
	entry: Pick<PlaylistEntry, "objective">
): PlaylistObjective {
	return entry.objective === "raid" ||
		entry.objective === "escort" ||
		entry.objective === "civilian" ||
		entry.objective === "fort" ||
		entry.objective === "gauntlet"
		? entry.objective
		: "none";
}

/** "5 points", "3 legs", "3 Engineers", "Hold 8 min" or "3 Spare Parts"; empty
 * without an objective. */
export function objectiveFact(objective: PlaylistObjective): string {
	if (objective === "raid") {
		return `${RAID_POINTS} points`;
	}
	if (objective === "civilian") {
		return `${CIVILIAN_ENGINEERS} Engineers`;
	}
	if (objective === "fort") {
		return `Hold ${HOLD_OUT_MINUTES} min`;
	}
	if (objective === "gauntlet") {
		return `${GAUNTLET_SPARE_PARTS} Spare Parts`;
	}
	return objective === "escort" ? `${ESCORT_LEGS} legs` : "";
}
