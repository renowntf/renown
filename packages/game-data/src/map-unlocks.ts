// How far a merc has worked through each map (owner, 1 Dec 2026): every
// different mission cleared on a map unlocks the next lobby background of
// that map, until its pool runs out. A stock or Workshop mission belongs to
// one map. Pure, so the site and the API count the same.

import { MVM_MISSIONS } from "./mvm-missions";
import { WORKSHOP_MISSIONS } from "./workshop";

const MAP_OF_MISSION: ReadonlyMap<string, string> = new Map(
	[...MVM_MISSIONS, ...WORKSHOP_MISSIONS].map((mission) => [
		mission.popfile,
		mission.mapId,
	])
);

/** The map a mission (its population file) is played on, or undefined. */
export function missionMapId(popfile: string): string | undefined {
	return MAP_OF_MISSION.get(popfile);
}

/**
 * How many different missions among `clearedMissions` each map has. A
 * mission cleared twice counts once; unknown missions count nowhere.
 */
export function clearedMissionsByMap(
	clearedMissions: Iterable<string>
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const popfile of new Set(clearedMissions)) {
		const mapId = missionMapId(popfile);
		if (mapId) {
			counts.set(mapId, (counts.get(mapId) ?? 0) + 1);
		}
	}
	return counts;
}
