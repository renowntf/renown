// One achievement's card: its coin, the metal it is struck in, the task for
// the next metal, a meter and the ladder of all four goals.

import type { AchievementState } from "@renown/game-data";
import {
	ACHIEVEMENT_TIERS,
	achievementTask,
	achievementUnit,
} from "@renown/game-data";

import { badgeModelName } from "../badge-3d/badge-models";
import { BadgeStill } from "../badge-3d/badge-still";
import { AchievementCoin, metalStyle } from "./achievements-coin";
import { formatNumber, Meter } from "./shared";

import "../../styles/achievements.css";

/** A goal in a few characters, for the ladder: 2.5M, 10k, 750. */
function short(value: number): string {
	if (value >= 1_000_000) {
		return `${Number((value / 1_000_000).toFixed(1))}M`;
	}
	if (value >= 10_000) {
		return `${Number((value / 1000).toFixed(1))}k`;
	}
	return formatNumber(value);
}

export function AchievementCard({ state }: { state: AchievementState }) {
	const { definition, next, tier, value } = state;
	const maxed = next === null;
	const current = ACHIEVEMENT_TIERS[tier];
	const upcoming = ACHIEVEMENT_TIERS[tier + 1];
	const goal = next ?? definition.goals[3];
	const coin = <AchievementCoin definition={definition} tier={tier} />;
	// Struck coins show their 3D model's still (#263); unstruck stay drawn.
	const model =
		tier >= 0
			? badgeModelName({ achievementId: definition.id, kind: "coin", tier })
			: null;
	return (
		<li
			className="ac-card"
			data-maxed={maxed}
			data-tier={current?.id ?? "none"}
			style={metalStyle(tier)}
		>
			<span className="ac-card__coin">
				{model ? (
					<BadgeStill
						className="ac-coin"
						fallback={coin}
						name={model}
						size={96}
					/>
				) : (
					coin
				)}
			</span>
			<span className="ac-card__text">
				<span className="ac-card__metal">
					{current ? current.label : "Not struck yet"}
				</span>
				<b>{definition.name}</b>
				<span className="ac-card__task">
					{maxed
						? `${achievementTask(definition, definition.goals[3])}.`
						: `${achievementTask(definition, goal)} for ${upcoming?.label}.`}
				</span>
				<span className="ac-card__meter">
					<Meter max={goal} value={Math.min(value, goal)} />
					<small>
						{formatNumber(value)} / {formatNumber(goal)}{" "}
						{achievementUnit(definition, goal)}
					</small>
				</span>
				<ol aria-label="Tiers" className="ac-ladder">
					{ACHIEVEMENT_TIERS.map((entry, index) => (
						<li
							data-got={index <= tier}
							data-tier={entry.id}
							key={entry.id}
							title={`${entry.label}: ${achievementTask(definition, definition.goals[index] ?? 0)}, +${entry.xp} XP`}
						>
							<i aria-hidden="true" />
							<span>{short(definition.goals[index] ?? 0)}</span>
						</li>
					))}
				</ol>
				{maxed ? (
					<span className="ac-card__title">Title: {definition.title}</span>
				) : null}
			</span>
		</li>
	);
}
