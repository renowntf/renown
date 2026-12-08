// A merc's counts on the robot bounties and their bonus objectives. Game
// servers track every bounty (server-contracts.ts) but no portal contract
// list holds one, so a signed-in portal answer carries these counts on their
// own, by the same contract ids, beside the lists (contract-progress.ts).

import { MVM_ROBOT_BOUNTIES } from "./mvm-robots";

/** Counts by bounty or bonus objective id. Ids with no count are left out. */
export type BountyProgress = Readonly<Record<string, number>>;

/** Every robot bounty id and every bonus objective id. */
const BOUNTY_IDS: ReadonlySet<string> = new Set(
	MVM_ROBOT_BOUNTIES.flatMap((bounty) => [
		bounty.id,
		...bounty.objectives.map((objective) => objective.id),
	])
);

/** A whole count of 0 or more, or undefined for anything else. */
function wholeCount(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: undefined;
}

/**
 * The bounty counts among a merc's contract counts: only bounty and bonus
 * objective ids, only whole counts of 0 or more.
 */
export function bountyProgressOf(
	counts: Iterable<readonly [string, unknown]>
): BountyProgress {
	const progress: Record<string, number> = {};
	for (const [id, value] of counts) {
		const count = wholeCount(value);
		if (BOUNTY_IDS.has(id) && count !== undefined) {
			progress[id] = count;
		}
	}
	return progress;
}

/** Bounty counts read from an answer that may hold anything there. */
export function reportedBountyProgress(value: unknown): BountyProgress {
	return typeof value === "object" && value !== null
		? bountyProgressOf(Object.entries(value))
		: {};
}

/** A bounty's or bonus objective's count, 0 when none was reported. */
export function bountyCount(
	progress: BountyProgress | undefined,
	id: string
): number {
	return (progress && Object.hasOwn(progress, id) ? progress[id] : 0) ?? 0;
}
