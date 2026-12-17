"use client";

// The live community goal, small: the boss the whole community fights, its
// art, its health on the boss bar (boss-bar.tsx, mini), the time left, the
// mercs in the fight, your own damage and the reward. One card for three
// places:
// - "board": at the head of the Contracts tab; the whole card opens the
//   fight in a dialog over the tab (community-goal-board.tsx)
// - "today": first in the home lobby's Today list (lobby/lobby-orders.tsx),
//   as a poster of the boss (goal-poster.tsx)
// - "strip": on a phone, one row on the lobby under the update strip
//   (lobby/lobby-view.tsx)
// The lobby's two lead to Contracts with the dialog open (goal-address.ts),
// in place, as the portal moves between its screens (portal/store-nav.ts).
// It shows only a goal from the API's answer that is running now
// (goal-card-pick.ts); otherwise it renders nothing. Styles:
// styles/community-goal-card.css.

import Link from "next/link";
import type { MouseEvent } from "react";

import { useClock } from "../playlist-data";
import { Rule } from "../portal/shared";
import { goTo } from "../portal/store-nav";
import { RobotHead } from "../robot-head";
import { useSeasonTheme } from "../season-theme";
import { bossArt } from "./boss-art";
import { BossBar } from "./boss-bar";
import { fmt } from "./community-words";
import { GOAL_HREF } from "./goal-address";
import {
	type GoalCardFacts,
	type GoalFeed,
	goalCardFacts,
	headlineGoal,
} from "./goal-card-pick";
import { GoalPoster } from "./goal-poster";
import type { CommunityGoalEntry } from "./use-community-goals";

import "../../styles/community/bar.css";
import "../../styles/community-goal-card.css";

export type GoalCardPlace = "board" | "strip" | "today";

/** A plain click opens the fight in place; a click that asks for a new tab
 * or window keeps the browser's own way. */
function openInPlace(event: MouseEvent<HTMLAnchorElement>) {
	if (
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	) {
		return;
	}
	event.preventDefault();
	goTo(GOAL_HREF);
}

function GoalStrip({ entry, now }: { entry: CommunityGoalEntry; now: number }) {
	const { definition, state } = entry;
	const facts = goalCardFacts(entry, now);
	return (
		<Link
			className="gc gc--strip"
			data-sound="item-paper"
			data-testid="community-goal-strip"
			href={GOAL_HREF}
			onClick={openInPlace}
		>
			<span className="gc__words">
				<span className="gc__kicker">Community contract</span>{" "}
				<b className="gc__name">{definition.boss.name}</b>
			</span>
			<BossBar
				definition={definition}
				festive={false}
				hp={facts.hp}
				mini
				state={state}
			/>
			{/* Named by the words on it, then the health the bar draws (WCAG
			    label in name); the space above is dropped by the flex row. */}
			<span className="gc__time">
				{facts.timeLeft}
				<span className="sr-only">
					, {Math.round(facts.health * 100)}% health
				</span>
			</span>
		</Link>
	);
}

/** Health, the mercs in the fight, your own damage (signed in only) and the
 * reward, each only with a number behind it. */
function GoalFacts({ facts, maxHp }: { facts: GoalCardFacts; maxHp: number }) {
	return (
		<dl className="gc__facts">
			<div>
				<dt>Health</dt>
				<dd>
					{(facts.health * 100).toFixed(1)}%{" "}
					<small>
						{fmt(facts.hp)} / {fmt(maxHp)}
					</small>
				</dd>
			</div>
			{facts.contributors > 0 ? (
				<div>
					<dt>Mercs</dt>
					<dd>
						{fmt(facts.contributors)} <small>in the fight</small>
					</dd>
				</div>
			) : null}
			{facts.mine ? (
				<div>
					<dt>You</dt>
					<dd>
						{facts.mine.damage > 0 ? (
							<>
								{fmt(facts.mine.damage)} <small>damage</small>
								{facts.mine.rank ? (
									<small> · #{fmt(facts.mine.rank)}</small>
								) : null}
							</>
						) : (
							<small>No damage yet</small>
						)}
					</dd>
				</div>
			) : null}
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
	);
}

/** The Contracts card itself, for a goal already picked. */
function GoalPanel({
	entry,
	festive,
	now,
	onOpen,
	place,
}: {
	entry: CommunityGoalEntry;
	/** The festive season: the boss wears the season's hat. */
	festive: boolean;
	now: number;
	/** On Contracts: opens the fight's dialog. */
	onOpen?: () => void;
	place: "board";
}) {
	const { definition, state } = entry;
	const facts = goalCardFacts(entry, now);
	const { badge, icon, kind } = bossArt(definition, festive);
	return (
		<article className={`gc gc--${place}`} data-testid="community-goal-card">
			<p className="gc__head">
				<span>{definition.name}</span>
				<span className="gc__time">{facts.timeLeft}</span>
			</p>
			<div className="gc__body">
				<div className="gc__who">
					<RobotHead
						badge={badge}
						className="gc__art"
						kind={kind}
						name={definition.boss.name}
						size={56}
						src={icon}
					/>
					<span className="gc__words">
						<b className="gc__name">{definition.boss.name}</b>
						<small>{definition.boss.epithet}</small>
					</span>
				</div>
				<BossBar
					definition={definition}
					festive={false}
					hp={facts.hp}
					mini
					state={state}
				/>
				<GoalFacts facts={facts} maxHp={state.maxHp} />
				{onOpen ? (
					<button
						aria-haspopup="dialog"
						className="rn-btn rn-btn--gold rn-btn--sm gc__go"
						data-sound="item-paper"
						data-testid="community-goal-open"
						onClick={onOpen}
						type="button"
					>
						See the fight
					</button>
				) : (
					<Link
						className="rn-btn rn-btn--gold rn-btn--sm gc__go"
						data-sound="item-paper"
						data-testid="community-goal-link"
						href={GOAL_HREF}
						onClick={openInPlace}
					>
						Join the fight
					</Link>
				)}
			</div>
		</article>
	);
}

/** The card for a goal feed at a given time; nothing when no goal runs. */
export function GoalCard({
	feed,
	festive = false,
	now,
	onOpen,
	place,
}: {
	feed: GoalFeed;
	/** The festive season: the lobby's poster hangs its lights and shows
	 * the boss in the season's hat. */
	festive?: boolean;
	now: number | null;
	/** The board's card opens the fight's dialog with this. */
	onOpen?: () => void;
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
		return (
			<GoalPoster
				entry={entry}
				facts={goalCardFacts(entry, now)}
				festive={festive}
				onGo={openInPlace}
			/>
		);
	}
	return (
		<section aria-label="Community contract" className="gc-board">
			<Rule note="Everybody against one robot">Community contract</Rule>
			<GoalPanel
				entry={entry}
				festive={festive}
				now={now}
				onOpen={onOpen}
				place="board"
			/>
		</section>
	);
}

/** The card on the clock, for a feed the caller already asks for (the lobby
 * asks once for its Today list and its phone strip; Contracts once for the
 * card and its dialog). */
export function CommunityGoalCard({
	feed,
	onOpen,
	place,
}: {
	feed: GoalFeed;
	onOpen?: () => void;
	place: GoalCardPlace;
}) {
	const now = useClock();
	const festive = useSeasonTheme().theme === "winter";
	return (
		<GoalCard
			feed={feed}
			festive={festive}
			now={now}
			onOpen={onOpen}
			place={place}
		/>
	);
}
