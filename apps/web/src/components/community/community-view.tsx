"use client";

// The whole community fight, as the Community tab of Contracts shows it
// (community-goal-board.tsx): one giant robot on a stage that the whole
// community fights from the website. The TF2 boss health bar across the top
// (Monoculus, Merasmus, the MvM Tank) with its phase notches and HP, damage
// numbers coming off the robot, this week's orders and what missing them
// costs, Mann Co. bulletins, the weekly vote, the feed in the Administrator's
// voice, the rewards, the top mercs and the signed-in merc's own damage.
//
// Every word and number comes from the goal's definition (game-data
// community-goals.ts), which Admin edits, and the API's answer; with no
// answer there is no boss on show, only a line saying so. The Smissmas dress
// (lights, snow on the stage) follows the site's season theme switch
// (season-theme.ts), so a boss from another season shows plain.
//
// The fight is goal-view.tsx and the cards beside it in this folder; this
// file picks which goal shows.

import { type ReactNode, useState } from "react";

import { useClock } from "../playlist-data";
import { RobotHead } from "../robot-head";
import { useSeasonTheme } from "../season-theme";
import { SkelLines } from "../skeleton-bars";
import { bossArt } from "./boss-art";
import { liveHp } from "./community-words";
import { GoalView } from "./goal-view";
import type { CommunityGoalEntry, CommunityLoad } from "./use-community-goals";

import "../../styles/community.css";

/** The fight on its way: the boss bar and a few lines (skeleton-bars.tsx). */
const FIGHT_WAIT = ["100%", "70%", "100%", "48%"] as const;

/** The goals in the API's answer, the season boss first. */
function sortGoals(goals: readonly CommunityGoalEntry[]) {
	return goals.toSorted(
		(a, b) =>
			(a.definition.cadence === "season" ? 0 : 1) -
			(b.definition.cadence === "season" ? 0 : 1)
	);
}

export function CommunityView({
	goals,
	load,
	titleId,
	vote,
}: {
	goals: readonly CommunityGoalEntry[];
	load: CommunityLoad;
	/** The heading's id. */
	titleId: string;
	vote: (goalId: string, optionId: string) => Promise<boolean>;
}) {
	const clock = useClock();
	const { theme } = useSeasonTheme();
	const festive = theme === "winter";
	const [picked, setPicked] = useState<string | null>(null);
	const now = clock ?? Date.now();
	const shown = sortGoals(goals);
	const entry = shown.find((item) => item.definition.id === picked) ?? shown[0];

	let body: ReactNode;
	if (entry) {
		body = (
			<GoalView
				entry={entry}
				festive={festive}
				key={entry.definition.id}
				now={now}
				onVote={(optionId) => vote(entry.definition.id, optionId)}
			/>
		);
	} else if (load === "loading") {
		body = (
			<SkelLines
				className="cg-note"
				height={22}
				label="Counting the damage"
				widths={FIGHT_WAIT}
			/>
		);
	} else if (load === "offline") {
		body = (
			<p className="cg-note cg-offline" role="status">
				The fight's numbers did not come in. Try again in a minute.
			</p>
		);
	} else {
		body = (
			<p className="cg-note">No community contract is running right now.</p>
		);
	}

	return (
		<div
			className={`cg ${festive ? "is-festive" : ""}`}
			data-testid="community-goal"
		>
			<header className="cg-head">
				<p className="rn-eyebrow">Community contract</p>
				<h2 id={titleId}>Everybody against one robot</h2>
				{shown.length > 1 ? (
					<div aria-label="Bosses" className="cg-tabs" role="tablist">
						{shown.map((item) => {
							const active = item.definition.id === entry?.definition.id;
							const hpShare = liveHp(item, clock) / item.state.maxHp;
							const art = bossArt(item.definition, festive);
							return (
								<button
									aria-selected={active}
									className={`cg-tab ${active ? "is-active" : ""}`}
									data-sound="item-paper"
									key={item.definition.id}
									onClick={() => setPicked(item.definition.id)}
									role="tab"
									type="button"
								>
									<RobotHead
										badge={art.badge}
										className="cg-tab__head"
										kind={art.kind}
										loading="eager"
										name={item.definition.boss.name}
										size={36}
										src={art.icon}
									/>
									<span>
										<small>
											{item.definition.cadence === "season"
												? "Season boss"
												: "This week"}
										</small>
										<b>{item.definition.boss.name}</b>
									</span>
									<em>{Math.round(hpShare * 100)}%</em>
								</button>
							);
						})}
					</div>
				) : null}
			</header>
			{body}
		</div>
	);
}
