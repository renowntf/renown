// The contract list a game server tracks: the configured list (with the
// Workshop mission contracts that are switched on), plus the contracts every
// server always tracks:
// - the 45 class mastery and 15 charged robot mastery contracts
//   (class-mastery-contracts.ts);
// - the 18 season board contracts and the 12 weapon mastery contracts
//   (season-contracts.ts);
// - the robot bounties of every stock mission, read from TF2's population
//   files (mvm-robots.ts): one or two 100 CP bounties per mission, its
//   headliner and, when it sends one at least 10 times, its regular, with
//   their bonus objectives as rows of their own;
// - the four Raid and Escort team objective contracts
//   (objective-contracts.ts);
// - the two Invasion contracts (invasion-contracts.ts);
// - the two Gauntlet contracts (gauntlet-playlist.ts).
//
// Only game servers, the sync check and contract XP get this list. The
// portal's contract lists stay as configured; the site shows the season board
// from Admin's season contracts, and mastery and bounties on their own
// boards, each by the same ids.

import {
	CHARGE_MASTERY_CONTRACTS,
	CLASS_MASTERY_CONTRACTS,
} from "./class-mastery-contracts";
import type { AdminContractDefinition } from "./contract-types";
import { GAUNTLET_CONTRACTS } from "./gauntlet-playlist";
import { INVASION_CONTRACTS } from "./invasion-contracts";
import { bountyContractRows, MVM_ROBOT_BOUNTIES } from "./mvm-robots";
import { OBJECTIVE_CONTRACTS } from "./objective-contracts";
import {
	MASTERY_SERVER_CONTRACTS,
	SEASON_SERVER_CONTRACTS,
} from "./season-contracts";
import { MAX_SERVER_CONTRACTS } from "./workshop";

/** Every robot bounty and its bonus objectives, as contract rows. */
export const ROBOT_BOUNTY_CONTRACTS: readonly AdminContractDefinition[] =
	MVM_ROBOT_BOUNTIES.flatMap(
		(bounty) => bountyContractRows(bounty) as AdminContractDefinition[]
	);

/** The contracts every game server tracks on top of the configured list. */
export const ALWAYS_TRACKED_CONTRACTS: readonly AdminContractDefinition[] = [
	...CLASS_MASTERY_CONTRACTS,
	...CHARGE_MASTERY_CONTRACTS,
	...SEASON_SERVER_CONTRACTS,
	...MASTERY_SERVER_CONTRACTS,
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
