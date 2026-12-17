// The side of an AOT mission wherever a page shows one (issue #177): the
// mission picker and playlists read it from the entry (PlaylistEntry
// aotSide), the live map, server list and match history from what the game
// server reported. A Renown server runs every AOT map on Defend unless its
// mission is an Attack one, so an AOT match that reported no side is Defend.

import { isAotPoolMap } from "./aot-map-pool";
import { type AotSide, EVERY_AOT_ROUTE, isAotSide } from "./aot-routes";
import { findMapById } from "./maps";

/** Whether Renown runs this map as Attack on Teufort: a normal TF2 map, not
 * an MvM one. */
export function isAotMapId(mapId: string): boolean {
	const id = mapId.trim().toLowerCase();
	if (id.length === 0) {
		return false;
	}
	return (
		findMapById(id)?.source === "standard" ||
		isAotPoolMap(id) ||
		EVERY_AOT_ROUTE.some((route) => route.mapId === id)
	);
}

/** The side of the AOT mission a match, run or server plays; null when it
 * is not an AOT mission. */
export function aotMissionSide(match: {
	aotSide?: unknown;
	mapId: string;
}): AotSide | null {
	if (!isAotMapId(match.mapId)) {
		return null;
	}
	return isAotSide(match.aotSide) ? match.aotSide : "defend";
}
