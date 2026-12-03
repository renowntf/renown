// Turning a contract Admin stored (any of its older field names) into the
// shapes the portal and the game servers use.

import {
	type AdminContractDefinition,
	type ContractDefinition,
	emptyContractReward,
	type MasteryContractDefinition,
	type SeasonContractDefinition,
} from "./contract-types";

export function normalizeAdminContract(
	entry: AdminContractDefinition
): ContractDefinition {
	if (!entry.id) {
		throw new Error("Configured contracts require an id");
	}
	const mapId = entry.mapId ?? entry.map ?? "any";
	const reward = entry.reward ?? entry.rewards ?? emptyContractReward();
	return {
		actorField:
			entry.actorField === "all" || entry.actorField === "player"
				? entry.actorField
				: undefined,
		actorType: entry.actorType,
		amountField: entry.amountField,
		cadence: entry.cadence ?? "season",
		description:
			entry.description ?? entry.displayName ?? entry.title ?? entry.id,
		event: entry.event,
		filters: entry.filters ?? {},
		goal: entry.goal ?? entry.target ?? 1,
		id: entry.id,
		mapId: mapId === "*" ? "any" : mapId,
		mission: entry.mission,
		mode: entry.mode === "any" || !entry.mode ? "rift" : entry.mode,
		...(entry.parent ? { parent: entry.parent } : {}),
		...(entry.points === undefined ? {} : { points: entry.points }),
		progress: Math.max(0, entry.progress ?? 0),
		reward,
		statKey: entry.statKey ?? "kills",
		title: entry.title ?? entry.displayName ?? entry.id,
	};
}

export function normalizeSeasonContract(
	entry: AdminContractDefinition
): SeasonContractDefinition {
	return {
		...normalizeAdminContract(entry),
		badge: entry.badge ?? entry.reward?.badge ?? entry.rewards?.badge ?? "",
		...(entry.holiday === "smissmas" ? { holiday: entry.holiday } : {}),
		season: entry.season ?? "season-0",
	};
}

export function normalizeMasteryContract(
	entry: AdminContractDefinition
): MasteryContractDefinition {
	const contract = normalizeAdminContract(entry);
	return {
		...contract,
		bonusXp: entry.bonusXp ?? contract.reward.bonusXp,
		className: entry.className ?? "Mercenary",
		masteryLevel: entry.masteryLevel ?? 1,
		weaponName: entry.weaponName ?? "Loadout",
	};
}
