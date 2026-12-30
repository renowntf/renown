// Which missions the signed-in player has cleared, read from the contracts the
// portal already sends. A mission is cleared once its "missionsCompleted"
// contract (`mission-<popfile>-complete`) reached its goal. Pure, so the Play
// screen, the achievements and any test read it the same way.

import type { PlaylistEntry, PortalSnapshot } from "@renown/game-data";

type Contracts = Pick<PortalSnapshot, "missionContracts">;

/**
 * The missions this player has cleared, by mission id: the population file,
 * as `MVM_MISSIONS[].id` and `PlaylistEntry.popfile` name it.
 */
export function clearedMissionIds(snapshot: Contracts): Set<string> {
	const cleared = new Set<string>();
	for (const contract of snapshot.missionContracts) {
		if (
			contract.statKey === "missionsCompleted" &&
			contract.progress >= contract.goal &&
			contract.mission
		) {
			cleared.add(contract.mission);
		}
	}
	return cleared;
}

/**
 * The missions this player has cleared in any season: the API's list, which
 * keeps every finished run, and the contracts of today, which start over each
 * season. The map stamps and the lobby backgrounds count these. The Play
 * screen's ticks do not: they follow the contracts.
 */
export function everClearedMissionIds(
	snapshot: Contracts & Pick<PortalSnapshot, "clearedMissions">
): Set<string> {
	const cleared = clearedMissionIds(snapshot);
	// An older API sends no list.
	for (const mission of snapshot.clearedMissions ?? []) {
		cleared.add(mission);
	}
	return cleared;
}

/** The run contracts of an Attack on Teufort route that end with every wave. */
function aotContractIds(routeId: string): readonly string[] {
	return [
		`daily-aot-${routeId}-rift`,
		`weekly-aot-${routeId}-rift`,
		`daily-aot-${routeId}-expedition`,
	];
}

/**
 * True when the player has cleared the mission behind a playlist entry. An
 * endless Expedition has nothing to clear. An Attack on Teufort route also
 * counts once one of its run contracts reached every wave, as in the
 * Collector's Book.
 */
export function isEntryCleared(
	entry: Pick<PlaylistEntry, "aotRouteId" | "mode" | "popfile">,
	snapshot: Contracts,
	cleared: ReadonlySet<string> = clearedMissionIds(snapshot)
): boolean {
	if (entry.mode === "expedition") {
		return false;
	}
	if (entry.popfile && cleared.has(entry.popfile)) {
		return true;
	}
	if (!entry.aotRouteId) {
		return false;
	}
	const ids = new Set(aotContractIds(entry.aotRouteId));
	return snapshot.missionContracts.some(
		(contract) => ids.has(contract.id) && contract.progress >= contract.goal
	);
}

/**
 * The ids of the entries the player has cleared. `alsoCleared` takes entry
 * ids the party API reports for this player (`me.cleared`), so the Play
 * screen and the party picker agree; an Expedition never counts.
 */
export function clearedEntryIds(
	entries: readonly PlaylistEntry[],
	snapshot: Contracts,
	alsoCleared: readonly string[] = []
): Set<string> {
	const missions = clearedMissionIds(snapshot);
	const reported = new Set(alsoCleared);
	const ids = new Set<string>();
	for (const entry of entries) {
		if (entry.mode === "expedition") {
			continue;
		}
		if (reported.has(entry.id) || isEntryCleared(entry, snapshot, missions)) {
			ids.add(entry.id);
		}
	}
	return ids;
}

/**
 * What the signed-in merc cleared, by rotation round (game-data
 * rotation-clears.ts): the set itself holds the entries cleared in this
 * round, and `before` those cleared only in an earlier round, which are open
 * again. Every screen that takes a plain set of cleared ids reads this one as
 * "cleared this round".
 */
export interface MissionClears extends ReadonlySet<string> {
	readonly before: ReadonlySet<string>;
}

const NOTHING: ReadonlySet<string> = new Set<string>();

export function missionClears(
	cleared: Iterable<string>,
	before: Iterable<string> = []
): MissionClears {
	const thisRound = new Set(cleared);
	return Object.assign(thisRound, {
		before: new Set([...before].filter((id) => !thisRound.has(id))),
	});
}

/** The entries cleared only in an earlier round; none for a plain set. */
export function clearedBefore(
	cleared: ReadonlySet<string>
): ReadonlySet<string> {
	return "before" in cleared ? (cleared as MissionClears).before : NOTHING;
}
