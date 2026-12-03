// Progress on the rotation: what a game server's stats grew by between two
// syncs, and how much of that counts for one contract.

import {
	CONTRACT_ROTATION_STAT_KEYS,
	type ContractRotationEntry,
	type ContractRotationStatKey,
} from "./contract-rotation";
import { positiveWhole } from "./lib/numbers";

/** Where one sync's stats were earned. A field is null when the sync does
 *  not show one place for the whole stretch (the map changed between two
 *  syncs, or no mission ran). */
export interface ContractRotationPlace {
	mapId: string | null;
	missionId: string | null;
}

/**
 * What a game server's stats grew by between two of its syncs. The stats
 * are its running totals for the merc, so the first sync from a game server
 * only sets the baseline (null before). A total that went down (a game
 * server that lost its data) counts nothing.
 */
export function rotationStatDeltas(
	before: Readonly<Record<string, unknown>> | null,
	after: Readonly<Record<string, unknown>>
): Partial<Record<ContractRotationStatKey, number>> {
	if (!before) {
		return {};
	}
	const deltas: Partial<Record<ContractRotationStatKey, number>> = {};
	for (const key of CONTRACT_ROTATION_STAT_KEYS) {
		const grown = positiveWhole(after[key]) - positiveWhole(before[key]);
		if (grown > 0) {
			deltas[key] = grown;
		}
	}
	return deltas;
}

/** How much one sync's stat growth moves a contract. */
export function rotationCredit(
	contract: Pick<
		ContractRotationEntry,
		"mapId" | "missionId" | "scope" | "statKey"
	>,
	deltas: Partial<Record<ContractRotationStatKey, number>>,
	place: ContractRotationPlace
): number {
	const amount = positiveWhole(deltas[contract.statKey]);
	if (amount === 0) {
		return 0;
	}
	if (contract.scope === "map" && place.mapId !== contract.mapId) {
		return 0;
	}
	if (contract.scope === "mission" && place.missionId !== contract.missionId) {
		return 0;
	}
	return amount;
}
