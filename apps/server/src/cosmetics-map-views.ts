import {
	clearedMissionsByMap,
	MVM_MISSION_CONTRACTS,
	WORKSHOP_MISSION_CONTRACTS,
} from "@renown/game-data";
import type { Db } from "mongodb";
import type { StoredServerProgress } from "./domain";
import { isRecord } from "./lib/stored-values";

// The clears that unlock a map's lobby views (game-data lobby-backgrounds.ts):
// a merc may equip a view once they have cleared as many different missions on
// its map as its place in the pool. A mission counts from a finished run or
// from its completed clear contract, as in the Collector's Book.

/** Most progress rows read for one merc. */
const PROGRESS_LIMIT = 64;

/** Mission-clear contract id to the mission it clears. */
const MISSION_OF_CONTRACT: ReadonlyMap<string, string> = new Map(
	[...MVM_MISSION_CONTRACTS, ...WORKSHOP_MISSION_CONTRACTS]
		.filter((contract) => contract.statKey === "missionsCompleted")
		.map((contract) => [contract.id, contract.mission])
);

/** How many different missions the merc has cleared on a map. */
export async function missionsClearedOn(
	db: Db,
	steamId: string,
	map: string
): Promise<number> {
	const [runs, rows] = await Promise.all([
		db
			.collection("renown_run_sessions")
			.distinct("missionId", { completed: true, steamId }),
		db
			.collection<StoredServerProgress>("renown_server_progress")
			.find({ steamId })
			.limit(PROGRESS_LIMIT)
			.toArray(),
	]);
	const cleared = new Set<string>();
	for (const missionId of runs as unknown[]) {
		if (typeof missionId === "string") {
			cleared.add(missionId);
		}
	}
	for (const row of rows) {
		const contracts: unknown = row.contracts;
		for (const contract of Array.isArray(contracts) ? contracts : []) {
			if (!isRecord(contract) || contract.completed !== true) {
				continue;
			}
			const mission =
				typeof contract.id === "string"
					? MISSION_OF_CONTRACT.get(contract.id)
					: undefined;
			if (mission) {
				cleared.add(mission);
			}
		}
	}
	return clearedMissionsByMap(cleared).get(map) ?? 0;
}
