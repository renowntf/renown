// The Australium bars one completed contract pays, the one rule the API
// credits by (cosmetics-bars.ts) and the site shows on a contract's pay line:
// - a season contract (the mission and map contracts, the season board and
//   weapon mastery): 9 bars;
// - a weekly contract: 3 bars;
// - a daily contract tied to one mission or AOT route: 3 bars;
// - any other daily contract: 1 bar;
// - nothing for a bonus objective (it pays CP into its contract), a loop
//   contract (a team objective) or a class mastery rank (it pays XP).
// The API applies it to the built-in, season, weapon mastery and configured
// contracts (contractBarRates); a robot bounty pays its XP only.

import { parseMasteryContractId } from "./class-mastery-contracts";
import { BAR_EARNINGS } from "./cosmetics/bars";

/** What the rule reads of a contract. */
export interface BarPayingContract {
	cadence: string;
	id: string;
	mission?: string;
	parent?: string;
}

/** The bars one completed contract pays, or 0. */
export function contractBars(contract: BarPayingContract): number {
	if (
		contract.parent ||
		contract.cadence === "loop" ||
		parseMasteryContractId(contract.id)
	) {
		return 0;
	}
	if (contract.cadence === "season") {
		return BAR_EARNINGS.seasonContract;
	}
	if (contract.cadence === "weekly") {
		return BAR_EARNINGS.weeklyContract;
	}
	return contract.mission && contract.mission !== "any"
		? BAR_EARNINGS.missionContract
		: BAR_EARNINGS.dailyContract;
}
