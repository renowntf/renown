// Contract progress on the portal is the merc's own count, never a number a
// contract definition or a stored Admin config carries. Every contract list
// of a portal snapshot goes through withContractProgress before it is served:
// a visitor and a new account get 0 on every contract, a signed-in merc the
// counts their game server last reported.

import type { ContractDefinition } from "./contract-types";
import type { PortalSnapshot } from "./portal";
import type { DailyRotation, WeeklyRotation } from "./rotations";

/** A merc's contract counts by contract id. */
export type ContractProgress = ReadonlyMap<string, number>;

/** A visitor's or a new account's counts: none, so 0 on every contract. */
export const NO_CONTRACT_PROGRESS: ContractProgress = new Map();

/** The parts of a portal snapshot that hold contracts. */
export type ContractLists = Pick<
	PortalSnapshot,
	| "dailyExpeditions"
	| "dailyMission"
	| "mapContracts"
	| "masteryContracts"
	| "missionContracts"
	| "seasonContracts"
	| "today"
	| "week"
	| "weeklyMissions"
>;

function counted<Contract extends ContractDefinition>(
	contract: Contract,
	progress: ContractProgress
): Contract {
	return { ...contract, progress: progress.get(contract.id) ?? 0 };
}

function countedAll<Contract extends ContractDefinition>(
	contracts: readonly Contract[],
	progress: ContractProgress
): Contract[] {
	return contracts.map((contract) => counted(contract, progress));
}

function countedDaily(
	rotation: DailyRotation,
	progress: ContractProgress
): DailyRotation {
	return { ...rotation, contract: counted(rotation.contract, progress) };
}

function countedWeekly(
	rotation: WeeklyRotation,
	progress: ContractProgress
): WeeklyRotation {
	return {
		...rotation,
		mission: counted(rotation.mission, progress),
		rift: counted(rotation.rift, progress),
	};
}

/**
 * The snapshot with every contract's progress replaced: the merc's count for
 * that contract id, else 0. Without counts every contract shows 0.
 */
export function withContractProgress<Snapshot extends ContractLists>(
	snapshot: Snapshot,
	progress: ContractProgress = NO_CONTRACT_PROGRESS
): Snapshot {
	return {
		...snapshot,
		dailyExpeditions: snapshot.dailyExpeditions.map((rotation) =>
			countedDaily(rotation, progress)
		),
		dailyMission: countedDaily(snapshot.dailyMission, progress),
		mapContracts: countedAll(snapshot.mapContracts, progress),
		masteryContracts: countedAll(snapshot.masteryContracts, progress),
		missionContracts: countedAll(snapshot.missionContracts, progress),
		seasonContracts: countedAll(snapshot.seasonContracts, progress),
		today: countedDaily(snapshot.today, progress),
		week: countedWeekly(snapshot.week, progress),
		weeklyMissions: snapshot.weeklyMissions.map((rotation) =>
			countedWeekly(rotation, progress)
		),
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/**
 * The counts a game server reported for a merc (`contracts` of a progress
 * row: `{ id, progress, completed }` entries). Read loosely, since rows from
 * older syncs may hold anything; entries that are not a contract id with a
 * whole count of 0 or more are left out.
 */
export function contractProgressFromReport(report: unknown): ContractProgress {
	const progress = new Map<string, number>();
	if (!Array.isArray(report)) {
		return progress;
	}
	for (const entry of report) {
		if (
			isRecord(entry) &&
			typeof entry.id === "string" &&
			typeof entry.progress === "number" &&
			Number.isFinite(entry.progress) &&
			entry.progress >= 0
		) {
			progress.set(entry.id, Math.floor(entry.progress));
		}
	}
	return progress;
}
