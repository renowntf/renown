"use client";

// Achievements: one coin per feat, struck again in a better metal at each
// goal. The metals are TF2's campaign coin grades: Gravel, Bronze, Silver,
// Australium. Every number comes from what the portal already holds: career
// stats and the Collector's Book.

import type { AchievementState, PortalSnapshot } from "@renown/game-data";
import {
	ACHIEVEMENT_CATEGORIES,
	ACHIEVEMENT_COIN_COUNT,
	ACHIEVEMENT_TIERS,
} from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";
import type { ReactNode } from "react";

import { useWayIn } from "../board-gate";
import { ShareBar } from "../share-bar";
import { useRobotLog } from "../use-robot-log";
import { AchievementCard } from "./achievements-card";
import { metalStyle } from "./achievements-coin";
import {
	achievementStates,
	coinsStruck,
	withServed,
} from "./achievements-count";
import {
	type AchievementFilter,
	filterShows,
	openFilters,
} from "./achievements-filters";
import { LevelsStrip } from "./achievements-levels";
import { useServedAchievements } from "./achievements-served";
import type { TokenInventory } from "./items-view";
import { AuthStrip, Meter, Rule } from "./shared";

import "../../styles/achievements.css";

// The showcase reads the coin and the states from here.
export { AchievementCoin } from "./achievements-coin";
export { achievementStates } from "./achievements-count";

export function AchievementsView({
	authenticated,
	inventory,
	showcase,
	snapshot,
	steamId,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	/** The profile showcase editor, shown under the levels. */
	showcase?: ReactNode;
	snapshot: PortalSnapshot;
	/** The signed-in merc's Steam id. With it, and while their records page
	 *  is open, a share bar sends it, /records/player/<id>; else no bar. */
	steamId?: string | null;
}) {
	const [filter, setFilter] = useBackState<AchievementFilter>(
		"medals:filter",
		"all"
	);
	const log = useRobotLog(authenticated);
	const served = useServedAchievements(authenticated);
	const states = withServed(
		achievementStates(snapshot, authenticated, log),
		served
	);
	const coins = coinsStruck(states);
	// The share sends the merc's records page, while they have one.
	const profile = steamId
		? `/records/player/${encodeURIComponent(steamId)}`
		: null;
	const profileOpen = useWayIn(profile);
	const byTier = ACHIEVEMENT_TIERS.map((entry, index) => ({
		...entry,
		count: states.filter((state) => state.tier >= index).length,
	}));
	const filters = openFilters(states);
	// A filter that has lost its coins falls back to Everything.
	const open = filters.some(([id]) => id === filter) ? filter : "all";
	const shown = (state: AchievementState) => filterShows(open, state);

	return (
		<section aria-label="Achievements" className="ac">
			{authenticated ? null : <AuthStrip what="strike your coins" />}
			<LevelsStrip
				authenticated={authenticated}
				coins={coins}
				inventory={inventory}
				log={log}
				snapshot={snapshot}
			/>
			{showcase}
			<header className="ac-head">
				<div>
					<h2>Achievements</h2>
				</div>
				<div className="ac-head__tally">
					<p>
						<b>{coins}</b> of {ACHIEVEMENT_COIN_COUNT} coins struck
					</p>
					<Meter max={ACHIEVEMENT_COIN_COUNT} value={coins} />
					<ul className="ac-tiers">
						{byTier.map((entry, index) => (
							<li key={entry.id} style={metalStyle(index)}>
								<i aria-hidden="true" />
								<span>{entry.label}</span>
								<b>
									{entry.count}/{states.length}
								</b>
							</li>
						))}
					</ul>
				</div>
			</header>

			{authenticated && steamId && profileOpen ? (
				<ShareBar
					className="sh-spot--profile"
					path={profile ?? undefined}
					text={`My Mann vs. Machine service record on Renown: ${coins} of ${ACHIEVEMENT_COIN_COUNT} achievement coins struck. Come see my best times.`}
					title={`${snapshot.profile.displayName} on Renown`}
				/>
			) : null}

			{filters.length > 0 ? (
				<div aria-label="Show" className="rn-picks ac-filter" role="tablist">
					{filters.map(([id, label]) => (
						<button
							aria-selected={open === id}
							className={open === id ? "is-on" : ""}
							key={id}
							onClick={() => setFilter(id)}
							role="tab"
							type="button"
						>
							{label}
						</button>
					))}
				</div>
			) : null}

			{ACHIEVEMENT_CATEGORIES.map((category) => {
				const list = states.filter(
					(state) => state.definition.category === category.id && shown(state)
				);
				if (list.length === 0) {
					return null;
				}
				const all = states.filter(
					(state) => state.definition.category === category.id
				);
				return (
					<section
						aria-label={category.label}
						className="ac-group"
						key={category.id}
					>
						<Rule
							note={`${coinsStruck(all)} of ${all.length * ACHIEVEMENT_TIERS.length} coins`}
						>
							{category.label}
						</Rule>
						<ul className="ac-grid">
							{list.map((state) => (
								<AchievementCard key={state.definition.id} state={state} />
							))}
						</ul>
					</section>
				);
			})}
		</section>
	);
}
