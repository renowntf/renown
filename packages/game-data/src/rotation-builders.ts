// One rotation slot from one candidate: the map, the contract it counts for
// and the label. Used by rotations.ts and the playlists, not part of the
// public API.

import type { RenownAdminConfig } from "./admin-config";
import { type AotRouteDefinition, aotExpeditionContractId } from "./aot-routes";
import { normalizeAdminContract } from "./contract-normalize";
import { type ContractDefinition, emptyContractReward } from "./contract-types";
import { CONTRACTS } from "./contracts";
import { isoDay } from "./lib/calendar";
import { weekKey } from "./lib/rotation-calendar";
import { findMapById, type MapDefinition } from "./maps";
import { MVM_MISSION_CONTRACTS } from "./mvm-mission-contracts";
import type { MvmMissionDefinition } from "./mvm-missions";
import type { RotationCandidate } from "./rotation-candidates";
import type { DailyRotation, WeeklyRotation } from "./rotations";

/** The map of a rotation slot; `what` names the slot in the error. */
export function requireMap(mapId: string, what: string): MapDefinition {
	const map = findMapById(mapId);
	if (!map) {
		throw new Error(`${what} map is not registered: ${mapId}`);
	}
	return map;
}

/** A contract by id: Admin's copy first, then the built-in one. */
function configuredContract(
	id: string,
	config: RenownAdminConfig
): ContractDefinition {
	const contract = config.contracts.find((entry) => entry.id === id);
	if (contract) {
		return normalizeAdminContract(contract);
	}
	const fallback = CONTRACTS.find((entry) => entry.id === id);
	if (fallback) {
		return fallback;
	}
	throw new Error(`Unknown configured contract: ${id}`);
}

/** The contract a stock or Workshop mission counts for in this mode. */
function configuredStockContract(
	mission: MvmMissionDefinition,
	mode: "rift" | "expedition",
	config: RenownAdminConfig
): ContractDefinition {
	const contracts = config.contracts.map(normalizeAdminContract);
	const contract = contracts.find(
		(entry) =>
			!entry.parent &&
			entry.mapId === mission.mapId &&
			(entry.mode === mode || entry.mode === "rift") &&
			(entry.mission === mission.popfile ||
				entry.cadence === (mode === "expedition" ? "daily" : "weekly"))
	);
	if (contract) {
		return contract;
	}
	const fallback = MVM_MISSION_CONTRACTS.find(
		(entry) => entry.mission === mission.popfile
	);
	if (fallback) {
		return normalizeAdminContract(fallback);
	}
	return {
		cadence: mode === "expedition" ? "daily" : "weekly",
		description: `Complete ${mission.name} on ${mission.mapId}.`,
		goal: mission.waves,
		id: `${mode}-${mission.id}-clear`,
		mapId: mission.mapId,
		mission: mission.popfile,
		mode,
		progress: 0,
		reward: emptyContractReward(),
		statKey: "wavesCleared",
		title: mission.name,
	};
}

/** A daily slot; `aotRoute` only for an AOT route. */
function dailyRotation(
	aotRoute: AotRouteDefinition | null,
	contract: ContractDefinition,
	date: Date,
	label: string,
	map: MapDefinition,
	mode: "rift" | "expedition"
): DailyRotation {
	return {
		...(aotRoute ? { aotRoute } : {}),
		contract,
		dateKey: isoDay(date),
		label,
		map,
		mode,
	};
}

/** A weekly Mission slot; `aotRoute` only for an AOT route. */
export function weeklyRotation(
	aotRoute: AotRouteDefinition | null,
	mission: ContractDefinition,
	date: Date,
	label: string,
	map: MapDefinition
): WeeklyRotation {
	return {
		...(aotRoute ? { aotRoute } : {}),
		label,
		map,
		mission,
		mode: "rift",
		rift: mission,
		weekKey: weekKey(date),
	};
}

export function createDailyRotationFromCandidate(
	candidate: RotationCandidate,
	date: Date,
	mode: "rift" | "expedition",
	config: RenownAdminConfig
): DailyRotation {
	if (candidate.kind === "aot") {
		const { route } = candidate;
		const contract = configuredContract(
			mode === "expedition"
				? aotExpeditionContractId(route)
				: `daily-aot-${route.id}-${mode}`,
			config
		);
		const map = requireMap(route.mapId, "AOT route");
		return dailyRotation(
			route,
			contract,
			date,
			`${route.label} · ${map.label}`,
			map,
			mode
		);
	}
	const { mission } = candidate;
	const map = requireMap(mission.mapId, "Stock route");
	return dailyRotation(
		null,
		configuredStockContract(mission, mode, config),
		date,
		`${mission.name} · ${map.label}`,
		map,
		mode
	);
}

export function createWeeklyRotationFromCandidate(
	candidate: RotationCandidate,
	date: Date,
	index: number,
	config: RenownAdminConfig,
	routeCount: number
): WeeklyRotation {
	const place = `${index + 1} / ${routeCount}`;
	if (candidate.kind === "aot") {
		const { route } = candidate;
		const mission = configuredContract(`weekly-aot-${route.id}-rift`, config);
		const map = requireMap(route.mapId, "AOT route");
		return weeklyRotation(
			route,
			mission,
			date,
			`Weekly route ${place} · ${map.label}`,
			map
		);
	}
	const map = requireMap(candidate.mission.mapId, "Stock route");
	return weeklyRotation(
		null,
		configuredStockContract(candidate.mission, "rift", config),
		date,
		`Weekly operation ${place} · ${map.label}`,
		map
	);
}
