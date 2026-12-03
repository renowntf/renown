// The contract list a game server tracks: the configured list (with the
// Workshop mission contracts that are switched on), plus the contracts every
// server always tracks:
// - the 45 class mastery contracts (class-mastery-contracts.ts);
// - the robot bounties of every stock mission, read from TF2's population
//   files (mvm-robots.ts): one 100 CP bounty per named robot, with its bonus
//   objectives as rows of their own;
// - the four Raid and Escort team objective contracts
//   (objective-contracts.ts);
// - the two Invasion contracts (invasion-contracts.ts);
// - the two Gauntlet contracts (gauntlet-playlist.ts).
//
// Only game servers and the sync check get this list. The portal's contract
// lists stay as configured; the site shows mastery and bounties on their own
// boards.

import { CLASS_MASTERY_CONTRACTS } from "./class-mastery-contracts";
import { GAUNTLET_CONTRACTS } from "./gauntlet-playlist";
import type { AdminContractDefinition } from "./contract-types";
import { INVASION_CONTRACTS } from "./invasion-contracts";
import { OBJECTIVE_CONTRACTS } from "./objective-contracts";
import { bountyContractRows, MVM_ROBOT_BOUNTIES } from "./mvm-robots";
import { MAX_SERVER_CONTRACTS } from "./workshop";

/** Every robot bounty and its bonus objectives, as contract rows. */
export const ROBOT_BOUNTY_CONTRACTS: readonly AdminContractDefinition[] =
	MVM_ROBOT_BOUNTIES.flatMap(
		(bounty) => bountyContractRows(bounty) as AdminContractDefinition[]
	);

/** The contracts every game server tracks on top of the configured list. */
export const ALWAYS_TRACKED_CONTRACTS: readonly AdminContractDefinition[] = [
	...CLASS_MASTERY_CONTRACTS,
	...ROBOT_BOUNTY_CONTRACTS,
	...OBJECTIVE_CONTRACTS,
	...INVASION_CONTRACTS,
	...GAUNTLET_CONTRACTS,
];

/**
 * The configured list plus every always-tracked contract it does not have. A
 * row the list already has is kept as it is, so an admin can tune one. When
 * the total would pass what a game server can track, the end of the
 * configured list gives way, which is where Workshop contracts sit. Safe to
 * run on its own result.
 */
export function withGameServerContracts<Contract extends { id?: string }>(
	contracts: readonly Contract[]
): readonly (Contract | AdminContractDefinition)[] {
	const known = new Set(contracts.map((contract) => contract.id));
	const extra = ALWAYS_TRACKED_CONTRACTS.filter(
		(contract) => !known.has(contract.id)
	);
	if (extra.length === 0) {
		return contracts;
	}
	const room = Math.max(0, MAX_SERVER_CONTRACTS - extra.length);
	return [...contracts.slice(0, room), ...extra];
}
