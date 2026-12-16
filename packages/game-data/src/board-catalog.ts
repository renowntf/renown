// The boards' game data: what stands whatever the game servers have
// reported (board-kinds.ts CATALOG_PAGES). A map has a profile, and a print
// on the wall of maps, while it has a mission to play: Valve's, the Steam
// Workshop's, or an Attack on Teufort route on a stock map.

import { EVERY_AOT_ROUTE } from "./aot-routes";
import { MVM_MISSIONS } from "./mvm-missions";
import { WORKSHOP_MISSIONS } from "./workshop";

/** True when the map has at least one mission, so a profile to open. */
export function mapHasProfile(mapId: string): boolean {
	return (
		MVM_MISSIONS.some((mission) => mission.mapId === mapId) ||
		WORKSHOP_MISSIONS.some((mission) => mission.mapId === mapId) ||
		EVERY_AOT_ROUTE.some((route) => route.mapId === mapId)
	);
}
