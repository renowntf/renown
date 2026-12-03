// The daily and weekly rotations: which maps and missions are up today and
// this week, under Admin's config.

import type { RenownAdminConfig } from "./admin-config";
import { resolveAdminConfig } from "./admin-config-resolve";
import type { AotRouteDefinition } from "./aot-routes";
import type { ContractDefinition } from "./contract-types";
import { CONTRACTS } from "./contracts";
import { byId } from "./lib/by-id";
import { isoDay } from "./lib/calendar";
import { cycleItem, dayIndex, weeklyIndex } from "./lib/rotation-calendar";
import { findMapById, type MapDefinition } from "./maps";
import type { GameModeId } from "./modes";
import {
	createDailyRotationFromCandidate,
	createWeeklyRotationFromCandidate,
	requireMap,
	weeklyRotation,
} from "./rotation-builders";
import {
	configuredRotationCandidates,
	dailyExpeditionCount,
	pickDistinctCandidates,
	weeklyMissionCount,
} from "./rotation-candidates";

export interface DailyRotation {
	aotRoute?: AotRouteDefinition;
	contract: ContractDefinition;
	dateKey: string;
	label: string;
	map: MapDefinition;
	mode: GameModeId;
}

export interface WeeklyRotation {
	aotRoute?: AotRouteDefinition;
	label: string;
	map: MapDefinition;
	mission: ContractDefinition;
	mode: GameModeId;
	rift: ContractDefinition;
	weekKey: string;
}

export const DAILY_MAP_IDS = [
	"mvm_rottenburg",
	"mvm_coaltown",
	"mvm_bigrock",
	"mvm_decoy",
	"mvm_mannhattan",
	"mvm_ghost_town",
	"mvm_mannworks",
] as const;
export const WEEKLY_MISSION_IDS = [
	"weekly-mannworks-mission",
	"weekly-bigrock-mission",
] as const;

export function getDailyMapCycle(): readonly MapDefinition[] {
	return DAILY_MAP_IDS.map((mapId) => requireMap(mapId, "Daily"));
}

function findContractById(id: string): ContractDefinition {
	return byId(CONTRACTS, id, "contract");
}

export function getWeeklyMissionCycle(): readonly ContractDefinition[] {
	return WEEKLY_MISSION_IDS.map(findContractById);
}

export function getDailyRotation(date: Date): DailyRotation {
	const mapId = cycleItem(DAILY_MAP_IDS, dayIndex(date));
	const map = findMapById(mapId);
	const contract = CONTRACTS.find(
		(entry) => entry.cadence === "daily" && entry.mapId === mapId
	);
	if (!(map && contract)) {
		throw new Error(`Daily rotation is not registered for map: ${mapId}`);
	}
	return {
		contract,
		dateKey: isoDay(date),
		label: new Intl.DateTimeFormat("en-US", {
			day: "numeric",
			month: "short",
			timeZone: "UTC",
		}).format(date),
		map,
		mode: contract.mode,
	};
}

export function getWeeklyRotation(date: Date): WeeklyRotation {
	const mission = findContractById(
		cycleItem(WEEKLY_MISSION_IDS, weeklyIndex(date))
	);
	const map = requireMap(mission.mapId, "Weekly");
	return weeklyRotation(
		null,
		mission,
		date,
		`Resets Tuesday · ${map.label}`,
		map
	);
}

export function getDailyExpeditionRotations(
	date: Date,
	config?: Partial<RenownAdminConfig>
): readonly DailyRotation[] {
	const resolved = resolveAdminConfig(config, date);
	const candidates = configuredRotationCandidates(resolved);
	const count = dailyExpeditionCount(resolved.operation);
	const start = dayIndex(date);
	const selected = pickDistinctCandidates(candidates, start, count);
	return selected.map((candidate) =>
		createDailyRotationFromCandidate(candidate, date, "expedition", resolved)
	);
}

export function getDailyMissionRotation(
	date: Date,
	config?: Partial<RenownAdminConfig>
): DailyRotation {
	const resolved = resolveAdminConfig(config, date);
	const candidates = configuredRotationCandidates(resolved);
	const expeditions = getDailyExpeditionRotations(date, resolved);
	const blockedMapIds = new Set(expeditions.map((rotation) => rotation.map.id));
	const candidate = pickDistinctCandidates(
		candidates,
		dayIndex(date) + 2,
		1,
		blockedMapIds
	)[0];
	if (!candidate) {
		throw new Error("Daily Mission rotation cannot be empty");
	}
	return createDailyRotationFromCandidate(candidate, date, "rift", resolved);
}

export function getWeeklyMissionRotations(
	date: Date,
	config?: Partial<RenownAdminConfig>
): readonly WeeklyRotation[] {
	const resolved = resolveAdminConfig(config, date);
	const candidates = configuredRotationCandidates(resolved);
	const count = weeklyMissionCount(resolved.operation);
	const start = weeklyIndex(date);
	const selected = pickDistinctCandidates(candidates, start, count);
	return selected.map((candidate, offset) =>
		createWeeklyRotationFromCandidate(candidate, date, offset, resolved, count)
	);
}
