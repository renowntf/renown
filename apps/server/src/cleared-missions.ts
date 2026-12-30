import type { Db } from "mongodb";

// The missions a merc has cleared, in any season, by population file. The
// Collector level (collector-store.ts) and the portal's own answer
// (routes/portal.ts), which the site's Book and lobby backgrounds read, share
// it, so a map stamp counts the same everywhere.
//
// Two sources count, and either is enough:
// - a finished run in `renown_run_sessions`, which stays for good;
// - a completed clear contract on a progress row. Those contracts start over
//   every season, so alone they would empty the stamps on its first day.

/**
 * The missions of a merc's finished runs, each once. The index on
 * { steamId, completed } answers it, so it reads that merc's finished runs
 * and nothing else.
 */
export async function readClearedRuns(
	db: Db,
	steamId: string
): Promise<string[]> {
	const missions: unknown[] = await db
		.collection("renown_run_sessions")
		.distinct("missionId", { completed: true, steamId });
	return missions.filter((id): id is string => typeof id === "string");
}

/** Every mission cleared by a finished run or a completed clear contract. */
export function clearedMissions(
	clearedRuns: readonly string[],
	completedContractIds: Iterable<string>,
	/** The mission behind each clear contract's id. */
	missionOf: ReadonlyMap<string, string>
): Set<string> {
	const cleared = new Set(clearedRuns);
	for (const id of completedContractIds) {
		const mission = missionOf.get(id);
		if (mission !== undefined) {
			cleared.add(mission);
		}
	}
	return cleared;
}
