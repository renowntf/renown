"use client";

// The community goal page: one giant robot on a stage that the whole
// community fights from the website. The TF2 boss health bar across the top
// (Monoculus, Merasmus, the MvM Tank) with its phase notches and HP, damage
// numbers coming off the robot, this week's orders and what missing them
// costs, Mann Co. bulletins, the weekly vote, the feed in the Administrator's
// voice, the rewards, and the signed-in merc's own damage.
//
// Every word and number comes from the goal's definition (game-data
// community-goals.ts), which Admin edits; the page has no boss of its own.
// The Smissmas dress (lights, snow on the stage) follows the site's season
// theme switch (season-theme.ts), so a boss from another season shows plain.
//
// The page is goal-view.tsx and the cards beside it in this folder; this
// file picks which goal shows.

import { useState } from "react";

import { useClock } from "../playlist-data";
import { useSeasonTheme } from "../season-theme";
import { bossArt } from "./boss-stage";
import { liveHp } from "./community-words";
import { GoalView } from "./goal-view";
import {
	type CommunityGoalEntry,
	type CommunityLoad,
	offlineCommunityGoals,
	useCommunityGoals,
} from "./use-community-goals";

import "../../styles/community.css";

export { BossBar } from "./boss-bar";
export { formatCountdown } from "./community-words";

function pickGoals(
	goals: CommunityGoalEntry[],
	load: CommunityLoad,
	now: number
) {
	if (load === "offline" && goals.length === 0) {
		return offlineCommunityGoals(now);
	}
	return goals.toSorted(
		(a, b) =>
			(a.definition.cadence === "season" ? 0 : 1) -
			(b.definition.cadence === "season" ? 0 : 1)
	);
}

export function CommunityView() {
	const { goals, load, vote } = useCommunityGoals();
	const clock = useClock();
	const { theme } = useSeasonTheme();
	const festive = theme === "winter";
	const [picked, setPicked] = useState<string | null>(null);
	const now = clock ?? Date.now();
	const shown = pickGoals(goals, load, now);
	const entry = shown.find((item) => item.definition.id === picked) ?? shown[0];

	return (
		<div
			className={`cg ${festive ? "is-festive" : ""}`}
			data-testid="community-goal"
		>
			<header className="cg-head">
				<p className="rn-eyebrow">Community goal</p>
				<h1>Everybody against one robot</h1>
				{shown.length > 1 ? (
					<div aria-label="Bosses" className="cg-tabs" role="tablist">
						{shown.map((item) => {
							const active = item.definition.id === entry?.definition.id;
							const hpShare = liveHp(item, clock) / item.state.maxHp;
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
									{/* biome-ignore lint/performance/noImgElement: small local icon */}
									<img
										alt=""
										height={36}
										src={bossArt(item.definition).icon}
										width={36}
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

			{load === "offline" ? (
				<p className="cg-note cg-offline" role="status">
					The live numbers are not in yet, so this is the boss as it starts.
				</p>
			) : null}

			{load === "loading" ? (
				<p className="cg-note cg-loading" role="status">
					Counting the damage...
				</p>
			) : entry ? (
				<GoalView
					entry={entry}
					festive={festive}
					key={entry.definition.id}
					now={now}
					onVote={(optionId) => vote(entry.definition.id, optionId)}
				/>
			) : (
				<p className="cg-note">No community goal is running right now.</p>
			)}
		</div>
	);
}
