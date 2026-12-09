// The metal one completed contract pays, the one rule the API credits by
// (cosmetics-metal.ts) and the site shows on a contract's pay line:
// - a season contract (the mission and map contracts, the season board and
//   weapon mastery): 1 Refined;
// - a weekly contract: 1 Reclaimed;
// - a daily contract tied to one mission or AOT route: 1 Reclaimed;
// - any other daily contract: 1 Scrap;
// - nothing for a bonus objective (it pays CP into its contract), a loop
//   contract (a team objective) or a class mastery rank (it pays XP).
// The API applies it to the built-in, season, weapon mastery and configured
// contracts (contractMetalRates); a robot bounty pays its XP only.

import { parseMasteryContractId } from "./class-mastery-contracts";
import { METAL_EARNINGS } from "./cosmetics/metal";

/** What the rule reads of a contract. */
export interface MetalPayingContract {
	cadence: string;
	id: string;
	mission?: string;
	parent?: string;
}

/** The Scrap one completed contract pays, or 0. */
export function contractMetalScrap(contract: MetalPayingContract): number {
	if (
		contract.parent ||
		contract.cadence === "loop" ||
		parseMasteryContractId(contract.id)
	) {
		return 0;
	}
	if (contract.cadence === "season") {
		return METAL_EARNINGS.seasonContract;
	}
	if (contract.cadence === "weekly") {
		return METAL_EARNINGS.weeklyContract;
	}
	return contract.mission && contract.mission !== "any"
		? METAL_EARNINGS.missionContract
		: METAL_EARNINGS.dailyContract;
}
