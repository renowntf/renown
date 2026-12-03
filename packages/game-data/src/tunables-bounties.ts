// Robot bounty rules with the admin tunables in force: the XP of each
// bounty tier, and a game server's contract list with them.

import { MVM_ROBOT_BOUNTIES, MVM_ROBOTS } from "./mvm-robots";
import type { TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";

const BOUNTY_BY_ID = new Map(
	MVM_ROBOT_BOUNTIES.map((bounty) => [bounty.id, bounty])
);

const BOSS_ROBOT_IDS = new Set(
	MVM_ROBOTS.filter((robot) => robot.kind === "boss").map((robot) => robot.id)
);

/** A robot bounty's XP by its tier, or undefined for any other contract. */
export function bountyXpWith(
	contractId: string | undefined,
	values: TunableValues = DEFAULT_TUNABLES
): number | undefined {
	const bounty = contractId ? BOUNTY_BY_ID.get(contractId) : undefined;
	if (!bounty) {
		return undefined;
	}
	const tuning = values.robotBounties;
	if (bounty.tier === "regular") {
		return tuning.regularXp;
	}
	return BOSS_ROBOT_IDS.has(bounty.robotId)
		? tuning.headlinerBossXp
		: tuning.headlinerXp;
}

/** True for a robot bounty row or one of its bonus objectives. */
export function isBountyContract(contract: {
	id?: string;
	parent?: string;
}): boolean {
	return Boolean(
		(contract.id && BOUNTY_BY_ID.has(contract.id)) ||
			(contract.parent && BOUNTY_BY_ID.has(contract.parent))
	);
}

/**
 * A game server's contract list with the bounty XP in force, and without the
 * bounties while they are off. Any other contract is left as it is.
 */
export function withTunedBounties<
	Contract extends {
		id?: string;
		parent?: string;
		reward?: { bonusXp: number } & object;
	},
>(
	contracts: readonly Contract[],
	values: TunableValues = DEFAULT_TUNABLES
): readonly Contract[] {
	if (values === DEFAULT_TUNABLES) {
		return contracts;
	}
	const out: Contract[] = [];
	for (const contract of contracts) {
		if (!values.robotBounties.enabled && isBountyContract(contract)) {
			continue;
		}
		const tuned = bountyXpWith(contract.id, values);
		out.push(
			tuned !== undefined && contract.reward
				? { ...contract, reward: { ...contract.reward, bonusXp: tuned } }
				: contract
		);
	}
	return out;
}
