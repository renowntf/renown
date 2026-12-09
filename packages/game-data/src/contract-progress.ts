// Contract progress on the portal is the merc's own count, never a number a
// contract definition or a stored Admin config carries. Every contract list
// of a portal answer goes through one of three rules before it is served or
// shown:
// - withContractProgress: a signed-in merc's answer, the counts their game
//   server last reported, else 0 (a new account gets 0 on every contract).
// - withoutContractProgress: an answer nobody signed in to (a visitor, the
//   shared bootstrap), with no progress field on any contract.
// - withReportedProgress: the site reading an answer, the counts it carries
//   kept and 0 where it has none, so a screen never shows a number the API
//   did not send.
// The robot bounty counts (bounty-progress.ts) follow the same three rules.

import {
	type BountyProgress,
	bountyProgressOf,
	reportedBountyProgress,
} from "./bounty-progress";
import type {
	ContractDefinition,
	MasteryContractDefinition,
	SeasonContractDefinition,
} from "./contract-types";
import type { PortalSnapshot } from "./portal";
import type { DailyRotation, WeeklyRotation } from "./rotations";

/** A merc's contract counts by contract id. */
export type ContractProgress = ReadonlyMap<string, number>;

/** A visitor's or a new account's counts: none, so 0 on every contract. */
export const NO_CONTRACT_PROGRESS: ContractProgress = new Map();

/** The parts of a portal snapshot that hold contracts. */
export type ContractLists = Pick<
	PortalSnapshot,
	| "bountyProgress"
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

type Unprogressed<Contract> = Omit<Contract, "progress">;

type PublicDaily = Omit<DailyRotation, "contract"> & {
	contract: Unprogressed<ContractDefinition>;
};

type PublicWeekly = Omit<WeeklyRotation, "mission" | "rift"> & {
	mission: Unprogressed<ContractDefinition>;
	rift: Unprogressed<ContractDefinition>;
};

/** The contract lists of an answer nobody signed in to: no progress at all. */
export interface PublicContractLists {
	dailyExpeditions: readonly PublicDaily[];
	dailyMission: PublicDaily;
	mapContracts: readonly Unprogressed<ContractDefinition>[];
	masteryContracts: readonly Unprogressed<MasteryContractDefinition>[];
	missionContracts: readonly Unprogressed<ContractDefinition>[];
	seasonContracts: readonly Unprogressed<SeasonContractDefinition>[];
	today: PublicDaily;
	week: PublicWeekly;
	weeklyMissions: readonly PublicWeekly[];
}

/** A snapshot whose contracts carry no progress field. */
export type WithoutContractProgress<Snapshot extends ContractLists> = Omit<
	Snapshot,
	keyof ContractLists
> &
	PublicContractLists;

/** The portal answer for a visitor and the shared bootstrap. */
export type PublicPortalSnapshot = WithoutContractProgress<PortalSnapshot>;

/** What every contract of either shape has in common. */
interface AnyContract {
	id: string;
	progress?: number;
}

/** The contract lists of a snapshot with or without progress. */
interface AnyContractLists {
	dailyExpeditions: readonly { contract: AnyContract }[];
	dailyMission: { contract: AnyContract };
	mapContracts: readonly AnyContract[];
	masteryContracts: readonly AnyContract[];
	missionContracts: readonly AnyContract[];
	seasonContracts: readonly AnyContract[];
	today: { contract: AnyContract };
	week: { mission: AnyContract; rift: AnyContract };
	weeklyMissions: readonly { mission: AnyContract; rift: AnyContract }[];
}

/**
 * Every contract of every list of a snapshot changed by one rule, everything
 * else kept. The three exported rules name the shape they return.
 */
function eachContract<Result>(
	snapshot: AnyContractLists,
	edit: (contract: AnyContract) => AnyContract
): Result {
	const daily = <Rotation extends { contract: AnyContract }>(
		rotation: Rotation
	) => ({ ...rotation, contract: edit(rotation.contract) });
	const weekly = <Rotation extends { mission: AnyContract; rift: AnyContract }>(
		rotation: Rotation
	) => ({
		...rotation,
		mission: edit(rotation.mission),
		rift: edit(rotation.rift),
	});
	const result = {
		...snapshot,
		dailyExpeditions: snapshot.dailyExpeditions.map(daily),
		dailyMission: daily(snapshot.dailyMission),
		mapContracts: snapshot.mapContracts.map(edit),
		masteryContracts: snapshot.masteryContracts.map(edit),
		missionContracts: snapshot.missionContracts.map(edit),
		seasonContracts: snapshot.seasonContracts.map(edit),
		today: daily(snapshot.today),
		week: weekly(snapshot.week),
		weeklyMissions: snapshot.weeklyMissions.map(weekly),
	};
	// Each edit keeps a contract's other fields, so the lists keep their
	// element types and only the progress field follows the rule.
	return result as Result;
}

/** A whole count of 0 or more, or undefined for anything else. */
function wholeCount(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: undefined;
}

/**
 * The snapshot with every contract's progress replaced: the merc's count for
 * that contract id, else 0. Without counts every contract shows 0. The
 * bounty counts are the merc's counts on bounty ids.
 */
export function withContractProgress<Snapshot extends ContractLists>(
	snapshot: Snapshot,
	progress: ContractProgress = NO_CONTRACT_PROGRESS
): Snapshot {
	const bountyProgress: BountyProgress = bountyProgressOf(progress);
	return {
		...eachContract<Snapshot>(snapshot, (contract) => ({
			...contract,
			progress: progress.get(contract.id) ?? 0,
		})),
		bountyProgress,
	};
}

/** The snapshot with no progress field on any contract and no bounty counts. */
export function withoutContractProgress<Snapshot extends ContractLists>(
	snapshot: Snapshot
): WithoutContractProgress<Snapshot> {
	const { bountyProgress: _counts, ...lists } = eachContract<Snapshot>(
		snapshot,
		({ progress: _left, ...contract }) => contract
	);
	// Each edit dropped the progress field, which is the public shape.
	return lists as unknown as WithoutContractProgress<Snapshot>;
}

/**
 * A portal answer as the site reads it: each contract's own count kept, 0 on
 * a contract that carries none (a visitor's answer carries none at all).
 */
export function withReportedProgress(
	snapshot: PublicPortalSnapshot
): PortalSnapshot {
	return {
		...eachContract<PortalSnapshot>(snapshot, (contract) => ({
			...contract,
			progress: wholeCount(contract.progress) ?? 0,
		})),
		bountyProgress: reportedBountyProgress(
			"bountyProgress" in snapshot ? snapshot.bountyProgress : undefined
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
		const count = isRecord(entry) ? wholeCount(entry.progress) : undefined;
		if (
			isRecord(entry) &&
			typeof entry.id === "string" &&
			count !== undefined
		) {
			progress.set(entry.id, count);
		}
	}
	return progress;
}
