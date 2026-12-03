// Contract Points and bonus objectives, as TF2's campaign contracts have
// them. A contract is worth some Contract Points (its goal). Its primary
// objective adds `points` per matching event. A bonus objective is a row of
// its own, with `parent` set to the contract's id: its goal is how many times
// it can count, and every count adds its `points` to the parent.
//
// The rules here are shared by the plugin, the API and the site.

import type { ContractDefinition, ContractReward } from "./contract-types";

/** The most one event or one objective count can add. */
export const CONTRACT_POINTS_MAX = 1000;
/** The most bonus objectives one contract has. TF2 has up to two. */
export const CONTRACT_OBJECTIVES_MAX = 3;

const NO_REWARD: ContractReward = {
	badge: "",
	bonusXp: 0,
	cosmetic: "",
	title: "",
};

/** True for a bonus objective row. */
export function isContractObjective(
	contract: Pick<ContractDefinition, "parent">
): boolean {
	return Boolean(contract.parent);
}

/** The bonus objectives of one contract, in list order. */
export function contractObjectives<Contract extends ContractDefinition>(
	contracts: readonly Contract[],
	parentId: string
): Contract[] {
	return contracts.filter((contract) => contract.parent === parentId);
}

function rewardIsEmpty(reward: ContractReward): boolean {
	return (
		reward.badge === "" &&
		reward.title === "" &&
		reward.cosmetic === "" &&
		reward.bonusXp === 0
	);
}

/**
 * The first thing wrong with the points and objectives of a contract list,
 * or undefined when there is nothing.
 */
export function contractPointsProblem(
	contracts: readonly ContractDefinition[]
): string | undefined {
	const byId = new Map<string, ContractDefinition>();
	for (const contract of contracts) {
		if (!byId.has(contract.id)) {
			byId.set(contract.id, contract);
		}
	}
	const counts = new Map<string, number>();
	for (const contract of contracts) {
		const points = contract.points ?? 1;
		if (
			!Number.isInteger(points) ||
			points < 1 ||
			points > CONTRACT_POINTS_MAX
		) {
			return `Contract ${contract.id} points must be a whole number from 1 to ${CONTRACT_POINTS_MAX}`;
		}
		if (!contract.parent) {
			continue;
		}
		if (contract.parent === contract.id) {
			return `Contract ${contract.id} cannot be its own parent`;
		}
		const parent = byId.get(contract.parent);
		if (!parent) {
			return `Contract ${contract.id} names an unknown parent ${contract.parent}`;
		}
		const problem = objectiveProblem(contract, parent);
		if (problem) {
			return problem;
		}
		const count = (counts.get(parent.id) ?? 0) + 1;
		if (count > CONTRACT_OBJECTIVES_MAX) {
			return `Contract ${parent.id} has more than ${CONTRACT_OBJECTIVES_MAX} bonus objectives`;
		}
		counts.set(parent.id, count);
		if (!rewardIsEmpty(contract.reward)) {
			return `Contract ${contract.id} is an objective and pays no reward`;
		}
	}
	return undefined;
}

/** What is wrong with an objective and the contract it names. */
function objectiveProblem(
	objective: ContractDefinition,
	parent: ContractDefinition
): string | undefined {
	if (parent.parent) {
		return `Contract ${objective.id} has a parent that is an objective itself`;
	}
	if (parent.cadence !== objective.cadence || parent.mode !== objective.mode) {
		return `Contract ${objective.id} must have the cadence and mode of its parent`;
	}
	return undefined;
}

/** One bonus objective of a campaign contract. */
export interface CampaignObjective {
	amountField?: string;
	description: string;
	event: string;
	filters?: Readonly<Record<string, string>>;
	id: string;
	/** What each count adds to the contract. */
	points: number;
	/** How many times it can count, TF2's "x/3". */
	times: number;
	title: string;
}

export interface CampaignContractSpec {
	/** Its goal is the Contract Points total; its event is the primary. */
	contract: ContractDefinition;
	objectives: readonly CampaignObjective[];
}

/** A TF2-style contract as rows: the contract, then its objectives. */
export function campaignContract(
	spec: CampaignContractSpec
): ContractDefinition[] {
	const parent = spec.contract;
	const rows: ContractDefinition[] = [
		{ ...parent },
		...spec.objectives.map(
			(objective): ContractDefinition => ({
				...(parent.actorField ? { actorField: parent.actorField } : {}),
				...(parent.actorType ? { actorType: parent.actorType } : {}),
				amountField: objective.amountField ?? "",
				cadence: parent.cadence,
				description: objective.description,
				event: objective.event,
				filters: objective.filters ?? {},
				goal: objective.times,
				id: objective.id,
				mapId: parent.mapId,
				...(parent.mission === undefined ? {} : { mission: parent.mission }),
				mode: parent.mode,
				parent: parent.id,
				points: objective.points,
				progress: 0,
				reward: { ...NO_REWARD },
				statKey: parent.statKey,
				title: objective.title,
			})
		),
	];
	const problem = contractPointsProblem(rows);
	if (problem) {
		throw new Error(problem);
	}
	return rows;
}

/** Where a contract's points came from, for display. */
export interface ContractPointsEarned {
	bonus: number;
	primary: number;
	total: number;
}

export function contractPointsEarned(
	contract: Pick<ContractDefinition, "progress">,
	objectives: readonly Pick<ContractDefinition, "points" | "progress">[]
): ContractPointsEarned {
	const bonus = objectives.reduce(
		(sum, objective) => sum + objective.progress * (objective.points ?? 1),
		0
	);
	const total = contract.progress;
	return { bonus, primary: Math.max(0, total - bonus), total };
}
