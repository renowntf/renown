import type { RunSession } from "@renown/game-data";
import {
	EVERY_AOT_ROUTE,
	MVM_MISSIONS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

import { playerFacing } from "../playlist-data";
import { timerMissionId } from "../records-routes";

// A run's mission as a player reads it. A game server reports the mission by
// its file name (mvm_decoy_int_x, ctf_2fort_adv_overclock); the site shows
// the mission's own name, never the file.

/** A mission id that is a file name, not words: no space, an underscore. */
const FILE_NAME = /^[a-z0-9]+(?:_[a-z0-9]+)+$/i;

/** A map straight from the Workshop: workshop-mvm_area_52-ugc512422248. */
const WORKSHOP_FILE = /^workshop[-/].*ugc\d+$/i;

/**
 * The mission's name from the game data: an MvM, Workshop or Attack on
 * Teufort mission, by id or popfile. Null for one the site does not know.
 */
export function knownMissionName(mission: string): string | null {
	const id = timerMissionId(mission);
	const mvm = [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].find(
		(entry) =>
			entry.id === mission ||
			entry.popfile === mission ||
			timerMissionId(entry.popfile) === id
	);
	if (mvm) {
		return mvm.name;
	}
	const route = EVERY_AOT_ROUTE.find(
		(entry) => entry.popfile === mission || timerMissionId(entry.popfile) === id
	);
	return route?.label ?? null;
}

/**
 * The name a run's mission goes by: its own name from the game data, else
 * the map's name, never a file name.
 */
export function runMissionLabel(
	run: Pick<RunSession, "mission">,
	mapLabel?: string | null
): string {
	const known = knownMissionName(run.mission);
	if (known) {
		return known;
	}
	if (WORKSHOP_FILE.test(run.mission)) {
		return mapLabel || "Workshop mission";
	}
	if (mapLabel && (FILE_NAME.test(run.mission) || run.mission === "run")) {
		return mapLabel;
	}
	return playerFacing(run.mission);
}
