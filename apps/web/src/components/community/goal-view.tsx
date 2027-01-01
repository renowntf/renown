// One community fight from top to bottom: the fight, what to do now, the
// merc, the rewards, the vote (only while it is open), and the rest on
// demand. A part with nothing to show is not there.

import type { ReactNode } from "react";
import { FightMore } from "./fight-more";
import { FightOrders } from "./fight-orders";
import type { MoreTab } from "./fight-place";
import { FightRewards } from "./fight-rewards";
import { FightStage } from "./fight-stage";
import { FightVote } from "./fight-vote";
import { FightYou } from "./fight-you";
import type { CommunityGoalEntry } from "./use-community-goals";

export function GoalView({
	authenticated,
	bosses,
	entry,
	festive,
	more,
	now,
	onMore,
	onRetry,
	onVote,
}: {
	authenticated: boolean;
	/** The boss switch, when more than one fight runs. */
	bosses: ReactNode;
	entry: CommunityGoalEntry;
	festive: boolean;
	/** The details tab the address asks for. */
	more: MoreTab | null;
	now: number;
	onMore: (tab: MoreTab | null) => void;
	/** Asks again, when the last ask failed. */
	onRetry?: () => void;
	onVote: (optionId: string) => Promise<boolean>;
}) {
	return (
		<>
			<FightStage
				bosses={bosses}
				entry={entry}
				festive={festive}
				now={now}
				onPhases={() => onMore("phases")}
			/>
			<FightOrders entry={entry} now={now} />
			<FightYou authenticated={authenticated} entry={entry} onRetry={onRetry} />
			<FightRewards entry={entry} festive={festive} now={now} />
			<FightVote
				authenticated={authenticated}
				entry={entry}
				now={now}
				onVote={onVote}
			/>
			<FightMore entry={entry} more={more} now={now} onOpen={onMore} />
		</>
	);
}
