// What the Raid, Escort and Gauntlet objectives add to a mission on the Play
// screen: the rule under "Objective" (or Gauntlet's stars), the short facts
// and the steps drawn as tiles.
// The words come from the playlist's own rules in @renown/game-data. Pure,
// no markup.

import type {
	PlaylistEntry,
	PlaylistId,
	PlaylistObjective,
} from "@renown/game-data";
import {
	ESCORT_LEGS,
	GAUNTLET_BOSS_XP,
	GAUNTLET_SPARE_PARTS,
	GAUNTLET_WAVE_XP,
	GAUNTLET_WAVES_PER_STAR,
	playlistById,
	RAID_POINTS,
} from "@renown/game-data";

/** The entry's objective; "none" when an older API sends no field. */
export function entryObjective(
	entry: Pick<PlaylistEntry, "objective">
): PlaylistObjective {
	return entry.objective === "raid" ||
		entry.objective === "escort" ||
		entry.objective === "gauntlet"
		? entry.objective
		: "none";
}

export interface ObjectiveRoute {
	/** Under the tiles: the count and the clock. */
	ends: readonly string[];
	label: string;
	/** One tile per point (A to E) or per leg (1 to 3). */
	steps: readonly string[];
	text: string;
}

/** The Raid points or Escort legs of a mission; null without them. */
export function objectiveRoute(
	playlistId: PlaylistId,
	entry: Pick<PlaylistEntry, "objective">
): ObjectiveRoute | null {
	const objective = entryObjective(entry);
	if (objective !== "raid" && objective !== "escort") {
		return null;
	}
	const playlist = playlistById(playlistId);
	const count = objective === "raid" ? RAID_POINTS : ESCORT_LEGS;
	return {
		ends: [objectiveFact(objective), playlist.durationLabel],
		label: "Objective",
		steps: Array.from({ length: count }, (_, index) =>
			objective === "raid" ? String.fromCharCode(65 + index) : String(index + 1)
		),
		text: `${playlist.rules[0] ?? playlist.tagline}, ${playlist.durationLabel} on the clock`,
	};
}

/** "5 points", "3 legs" or "3 Spare Parts"; empty without an objective. */
export function objectiveFact(objective: PlaylistObjective): string {
	if (objective === "raid") {
		return `${RAID_POINTS} points`;
	}
	if (objective === "gauntlet") {
		return `${GAUNTLET_SPARE_PARTS} Spare Parts`;
	}
	return objective === "escort" ? `${ESCORT_LEGS} legs` : "";
}

/** Gauntlet's stars: by depth, one per 5 waves cleared. */
export const GAUNTLET_STARS_RULE = {
	ends: "Waves cleared",
	label: "Stars",
	text: `One star for every ${GAUNTLET_WAVES_PER_STAR} waves cleared, until the Spare Parts run out`,
	wavesPerStar: GAUNTLET_WAVES_PER_STAR,
} as const;

/** What a Gauntlet run pays on top of its credits, when it ends. */
export const GAUNTLET_PAY_LINE = `+${GAUNTLET_WAVE_XP} XP a wave cleared, +${GAUNTLET_BOSS_XP} a boss wave, when the run ends`;
