// A merc's counts on the robot bounties and their bonus objectives. Game
// servers track every bounty (server-contracts.ts) but no portal contract
// list holds one, so a signed-in portal answer carries these counts on their
// own, by the same contract ids, beside the lists (contract-progress.ts).

/** Counts by bounty or bonus objective id. Ids with no count are left out. */
export type BountyProgress = Readonly<Record<string, number>>;

/**
 * The shape of a robot bounty's id and of its bonus objectives' ids, as
 * mvm-robots.ts makes them, and of no other contract's. A shape and not the
 * list of bounties: every page reads the portal answer, and the list would
 * bring the whole robot roster with it. A test holds the two together.
 */
const BOUNTY_ID = /^mission-[a-z0-9-]+-robot-[a-z0-9_-]+$/;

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
		if (BOUNTY_ID.test(id) && count !== undefined) {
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
