// The missions a rotation picks from: stock and Workshop missions, AOT
// routes, or both, as Admin allows. Used by the rotation and playlist
// modules, not part of the public API.

import type { OperationConfig, RenownAdminConfig } from "./admin-config";
import {
	AOT_ROUTES,
	ATTACK_ROUTES,
	type AotRouteDefinition,
} from "./aot-routes";
import { cycleItem } from "./lib/rotation-calendar";
import { MVM_MISSIONS, type MvmMissionDefinition } from "./mvm-missions";
import { enabledWorkshopMissions } from "./workshop";

export type RotationCandidate =
	| { kind: "aot"; route: AotRouteDefinition }
	| { kind: "stock"; mission: MvmMissionDefinition };

/** What every candidate has, whichever kind it is. */
export interface CandidateFacts {
	mapId: string;
	popfile: string;
	title: string;
	waves: number;
}

export function candidateFacts(candidate: RotationCandidate): CandidateFacts {
	if (candidate.kind === "aot") {
		const { route } = candidate;
		return {
			mapId: route.mapId,
			popfile: route.popfile,
			title: route.label,
			waves: route.waves,
		};
	}
	const { mission } = candidate;
	return {
		mapId: mission.mapId,
		popfile: mission.popfile,
		title: mission.name,
		waves: mission.waves,
	};
}

export function rotationCandidateMapId(candidate: RotationCandidate): string {
	return candidateFacts(candidate).mapId;
}

/** The most Expedition picks a day Admin can set. */
export const MAX_DAILY_EXPEDITIONS = 2;
/** The most Mission picks a week Admin can set. */
export const MAX_WEEKLY_MISSIONS = 5;

/** Expedition picks a day: 1 or 2, as Admin set. */
export function dailyExpeditionCount(operation: OperationConfig): number {
	return Math.min(
		MAX_DAILY_EXPEDITIONS,
		Math.max(1, Math.trunc(operation.dailyExpeditionCount))
	);
}

/** Mission picks a week: 1 to 5, as Admin set. */
export function weeklyMissionCount(operation: OperationConfig): number {
	return Math.min(
		MAX_WEEKLY_MISSIONS,
		Math.max(1, Math.trunc(operation.weeklyMissionCount))
	);
}

/**
 * `count` candidates from `start` on, each on a map not taken yet (nor in
 * `blockedMapIds`). When there are not enough maps, the list repeats.
 */
export function pickDistinctCandidates(
	candidates: readonly RotationCandidate[],
	start: number,
	count: number,
	blockedMapIds: ReadonlySet<string> = new Set()
): readonly RotationCandidate[] {
	const selected: RotationCandidate[] = [];
	const seenMapIds = new Set(blockedMapIds);
	for (
		let offset = 0;
		offset < candidates.length && selected.length < count;
		offset++
	) {
		const candidate = cycleItem(candidates, start + offset);
		const mapId = rotationCandidateMapId(candidate);
		if (seenMapIds.has(mapId)) {
			continue;
		}
		seenMapIds.add(mapId);
		selected.push(candidate);
	}
	for (let offset = 0; selected.length < count; offset++) {
		selected.push(cycleItem(candidates, start + offset));
	}
	return selected;
}

/** The AOT routes Admin enabled, map and mission included; all when none. */
export function configuredAotRoutes(
	config: RenownAdminConfig
): readonly AotRouteDefinition[] {
	const mapIds = new Set(config.enabledMapIds);
	const missionIds = new Set(config.enabledMissionIds);
	const routeIds = new Set(config.enabledAotRouteIds);
	const routes = AOT_ROUTES.filter(
		(route) =>
			routeIds.has(route.id) &&
			mapIds.has(route.mapId) &&
			missionIds.has(route.popfile)
	);
	return routes.length > 0 ? routes : AOT_ROUTES;
}

/** The Attack routes Admin enabled for Invasion; all when none. */
export function configuredAttackRoutes(
	config: RenownAdminConfig
): readonly AotRouteDefinition[] {
	const routeIds = new Set(config.enabledAotRouteIds);
	const routes = ATTACK_ROUTES.filter((route) => routeIds.has(route.id));
	return routes.length > 0 ? routes : ATTACK_ROUTES;
}

/** Every candidate of the rotation pool Admin picked; the AOT routes when empty. */
export function configuredRotationCandidates(
	config: RenownAdminConfig
): readonly RotationCandidate[] {
	const mapIds = new Set(config.enabledMapIds);
	const missionIds = new Set(config.enabledMissionIds);
	const stock = [
		...MVM_MISSIONS.filter(
			(mission) => mapIds.has(mission.mapId) && missionIds.has(mission.popfile)
		),
		...enabledWorkshopMissions(config.enabledMapIds, config.enabledMissionIds),
	].map((mission) => ({ kind: "stock" as const, mission }));
	const aot = configuredAotRoutes(config).map((route) => ({
		kind: "aot" as const,
		route,
	}));
	const candidates =
		config.operation.rotationPool === "stock"
			? stock
			: config.operation.rotationPool === "aot"
				? aot
				: [...stock, ...aot];
	if (candidates.length > 0) {
		return candidates;
	}
	return AOT_ROUTES.map((route) => ({ kind: "aot" as const, route }));
}
