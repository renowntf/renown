"use client";

// Feeds the lobby look store the merc's different cleared missions per map,
// so each clear on a map unlocks that map's next background (owner, 1 Dec
// 2026). A guest has none. While the session or the merc's own data is still
// on its way, nothing is told, so a background equipped before keeps showing.

import { clearedMissionsByMap, type PortalSnapshot } from "@renown/game-data";
import { useEffect } from "react";

import { everClearedMissionIds } from "../mission-progress";
import { setMapClears } from "./use-lobby-look";

export function useMapUnlocks({
	authenticated,
	ready,
	snapshot,
}: {
	authenticated: boolean;
	/** True once the session is known and, when signed in, the merc's data
	 * came from the API or the device's saved copy. */
	ready: boolean;
	snapshot: Pick<PortalSnapshot, "clearedMissions" | "missionContracts">;
}) {
	useEffect(() => {
		if (!ready) {
			return;
		}
		setMapClears(
			authenticated
				? clearedMissionsByMap(everClearedMissionIds(snapshot))
				: new Map()
		);
	}, [authenticated, ready, snapshot]);
}
