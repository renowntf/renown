"use client";

// The season boss's health left, on the Community tab of Contracts
// (portal/contracts-view.tsx). Apart from the tab's own board
// (community-goal-board.tsx): the row of tabs shows it at once, and the
// board's code comes only when the tab is opened.

import { liveHp } from "./community-words";
import { useCommunityGoals } from "./use-community-goals";

import "../../styles/community/contract-tab.css";

/** The season boss's health left, on the Community tab; nothing while no
 * goal runs. */
export function CommunityBossHealth() {
	const { goals } = useCommunityGoals();
	const boss =
		goals.find((entry) => entry.definition.cadence === "season") ?? goals[0];
	if (!boss || boss.state.maxHp <= 0) {
		return null;
	}
	const share = Math.max(
		0,
		Math.min(100, Math.round((liveHp(boss, null) / boss.state.maxHp) * 100))
	);
	const label = `${boss.definition.boss.name}: ${share}% health left`;
	return (
		<span aria-label={label} className="cx-boss-hp" role="img" title={label}>
			<i style={{ width: `${share}%` }} />
		</span>
	);
}
