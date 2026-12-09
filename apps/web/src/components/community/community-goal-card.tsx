"use client";

// The live community goal, small: the boss the whole community fights, its
// health on the boss bar (boss-bar.tsx, mini), the reward, the time left, and
// the way to /community. One card for three places:
// - "today": first in the home lobby's Today list (lobby/lobby-orders.tsx)
// - "board": first on the Contracts tab (portal/contracts-view.tsx)
// - "strip": on a phone, one row on the lobby under the update strip
//   (lobby/lobby-view.tsx)
// It shows only a goal from the API's answer that is running now
// (goal-card-pick.ts); otherwise it renders nothing. Styles:
// styles/community-goal-card.css.

import Link from "next/link";

import { useClock } from "../playlist-data";
import { Rule } from "../portal/shared";
import { BossBar } from "./boss-bar";
import { fmt } from "./community-words";
import { type GoalFeed, goalCardFacts, headlineGoal } from "./goal-card-pick";
import { type CommunityGoalEntry, useCommunityGoals } from "./use-community-goals";

import "../../styles/community/bar.css";
import "../../styles/community-goal-card.css";

export type GoalCardPlace = "board" | "strip" | "today";

const HREF = "/community";

function GoalStrip({
	entry,
	now,
}: {
	entry: CommunityGoalEntry;
	now: number;
}) {
	const { definition, state } = entry;
	const facts = goalCardFacts(entry, now);
	return (
		<Link
			aria-label={`Community goal: ${definition.boss.name}, ${Math.round(facts.health * 100)}% health, ${facts.timeLeft}`}
			className="gc gc--strip"
			data-testid="community-goal-strip"
			href={HREF}
		>
			<span className="gc__words">
				<span className="gc__kicker">Community goal</span>
				<b className="gc__name">{definition.boss.name}</b>
			</span>
			<BossBar
				definition={definition}
				festive={false}
				hp={facts.hp}
				mini
				state={state}
			/>
			<span className="gc__time">{facts.timeLeft}</span>
		</Link>
	);
}

function GoalPanel({
	entry,
	now,
	place,
}: {
	entry: CommunityGoalEntry;
	now: number;
	place: "board" | "today";
}) {
	const { definition, state } = entry;
	const facts = goalCardFacts(entry, now);
	return (
		<article className={`gc gc--${place}`} data-testid="community-goal-card">
			<p className="gc__head">
				<span>{place === "today" ? "Community goal" : definition.name}</span>
				<span className="gc__time">{facts.timeLeft}</span>
			</p>
			<div className="gc__body">
				<div className="gc__who">
					<b className="gc__name">{definition.boss.name}</b>
					<small>{definition.boss.epithet}</small>
				</div>
				<BossBar
					definition={definition}
					festive={false}
					hp={facts.hp}
					mini
					state={state}
				/>
				<dl className="gc__facts">
					<div>
						<dt>Health</dt>
						<dd>
							{(facts.health * 100).toFixed(1)}%{" "}
							<small>
								{fmt(facts.hp)} / {fmt(state.maxHp)}
							</small>
						</dd>
					</div>
					{facts.reward ? (
						<div>
							<dt>Reward</dt>
							<dd>
								{facts.reward.name}
								{facts.reward.more > 0 ? (
									<>
										{" "}
										<small>and {facts.reward.more} more</small>
									</>
								) : null}
							</dd>
						</div>
					) : null}
				</dl>
				<Link
					className="rn-btn rn-btn--gold rn-btn--sm gc__go"
					data-testid="community-goal-link"
					href={HREF}
				>
					Join the fight
				</Link>
			</div>
		</article>
	);
}

/** The card for a goal feed at a given time; nothing when no goal runs. */
export function GoalCard({
	feed,
	now,
	place,
}: {
	feed: GoalFeed;
	now: number | null;
	place: GoalCardPlace;
}) {
	const entry = now === null ? null : headlineGoal(feed, now);
	if (!entry || now === null) {
		return null;
	}
	if (place === "strip") {
		return <GoalStrip entry={entry} now={now} />;
	}
	if (place === "today") {
		return <GoalPanel entry={entry} now={now} place="today" />;
	}
	return (
		<section aria-label="Community goal" className="gc-board">
			<Rule note="Everybody against one robot">Community goal</Rule>
			<GoalPanel entry={entry} now={now} place="board" />
		</section>
	);
}

/** The card on the clock, for a feed the caller already asks for (the lobby
 * asks once for its Today list and its phone strip). */
export function CommunityGoalCard({
	feed,
	place,
}: {
	feed: GoalFeed;
	place: GoalCardPlace;
}) {
	const now = useClock();
	return <GoalCard feed={feed} now={now} place={place} />;
}

/** The card that asks the API itself, where nothing else does. */
export function LiveCommunityGoalCard({ place }: { place: GoalCardPlace }) {
	const { goals, load } = useCommunityGoals();
	return <CommunityGoalCard feed={{ goals, load }} place={place} />;
}
