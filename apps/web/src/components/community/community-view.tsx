"use client";

// The whole community fight, as the Community tab of Contracts shows it
// (community-goal-board.tsx): one giant robot that the whole community fights
// from the website. This file picks which fight shows (the boss switch, kept
// in the address) and draws the waiting, offline and empty states; the fight
// itself is goal-view.tsx and the fight-* files beside it.
//
// Every word and number comes from the goal's definition (game-data
// community-goals.ts), which Admin edits, and the API's answer; with no
// answer there is no boss on show, only a line saying so. The Smissmas dress
// (lights, the winter scene, hats) follows the site's season theme switch
// (season-theme.ts), so a boss from another season shows plain.

import { type ReactNode, useState } from "react";

import { useClock } from "../playlist-data";
import { RecordWait } from "../portal/record-wait";
import { RobotHead } from "../robot-head";
import { useSeasonTheme } from "../season-theme";
import { siteTime } from "../site-clock";
import { SkelLines } from "../skeleton-bars";
import { bossArt } from "./boss-art";
import { GoalView } from "./goal-view";
import type { CommunityGoalEntry, CommunityLoad } from "./use-community-goals";
import { useFightPlace } from "./use-fight-place";

import "../../styles/community.css";

/** The fight on its way: the boss's name, his phase and his bar. */
const FIGHT_WAIT = ["46%", "24%", "100%"] as const;

/** The goals in the API's answer, the season boss first. */
function sortGoals(goals: readonly CommunityGoalEntry[]) {
	return goals.toSorted(
		(a, b) =>
			(a.definition.cadence === "season" ? 0 : 1) -
			(b.definition.cadence === "season" ? 0 : 1)
	);
}

/** The bosses' heads in the stage's corner; none with a single fight. */
function BossSwitch({
	festive,
	goals,
	onPick,
	picked,
}: {
	festive: boolean;
	goals: readonly CommunityGoalEntry[];
	/** Told the goal's id, or null for the first one. */
	onPick: (goalId: string | null) => void;
	picked: string;
}) {
	if (goals.length < 2) {
		return null;
	}
	return (
		<div aria-label="Bosses" className="cf-bosses" role="tablist">
			{goals.map(({ definition }, index) => {
				const art = bossArt(definition, festive);
				const when =
					definition.cadence === "season" ? "Season boss" : "This week";
				return (
					<button
						aria-label={`${definition.boss.name}, ${when.toLowerCase()}`}
						aria-selected={definition.id === picked}
						className="cf-boss"
						data-sound="item-paper"
						key={definition.id}
						onClick={() => onPick(index === 0 ? null : definition.id)}
						role="tab"
						title={when}
						type="button"
					>
						<RobotHead
							badge={art.badge}
							className="cf-boss__head"
							kind={art.kind}
							loading="eager"
							name={definition.boss.name}
							size={74}
							src={art.icon}
							title={when}
						/>
					</button>
				);
			})}
		</div>
	);
}

export function CommunityView({
	authenticated,
	failed,
	goals,
	load,
	onRetry,
	vote,
}: {
	authenticated: boolean;
	/** The last ask failed, and the goals are from before it. */
	failed: boolean;
	goals: readonly CommunityGoalEntry[];
	load: CommunityLoad;
	/** Asks for the goals again. */
	onRetry: () => void;
	vote: (goalId: string, optionId: string) => Promise<boolean>;
}) {
	const clock = useClock();
	const [opened] = useState(() => Date.now());
	const { theme } = useSeasonTheme();
	const festive = theme === "winter";
	const place = useFightPlace();
	const now = siteTime(clock ?? opened);
	const shown = sortGoals(goals);
	const entry =
		shown.find((item) => item.definition.id === place.boss) ?? shown[0];

	let body: ReactNode;
	if (entry) {
		const { id } = entry.definition;
		body = (
			<GoalView
				authenticated={authenticated}
				bosses={
					<BossSwitch
						festive={festive}
						goals={shown}
						onPick={place.pickBoss}
						picked={id}
					/>
				}
				entry={entry}
				festive={festive}
				key={id}
				more={place.more}
				now={now}
				onMore={place.openMore}
				onRetry={failed ? onRetry : undefined}
				onVote={(optionId) => vote(id, optionId)}
			/>
		);
	} else if (load === "loading") {
		body = (
			<div className="cf-stage is-waiting">
				<SkelLines
					className="cf-plate"
					height={44}
					label="Counting the damage"
					widths={FIGHT_WAIT}
				/>
			</div>
		);
	} else if (load === "offline") {
		body = (
			<RecordWait
				record={{ retry: onRetry, state: "error" }}
				what="the community fight"
			/>
		);
	} else {
		body = (
			<p className="cf-note">No community contract is running right now.</p>
		);
	}

	return (
		<div className="cf" data-testid="community-goal">
			{body}
		</div>
	);
}
