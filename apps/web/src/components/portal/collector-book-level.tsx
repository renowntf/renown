"use client";

// The Collector level: its book-plate seal, and the card with the bar to the
// next level.

import type { CollectorLevelState } from "@renown/game-data";
import { COLLECTOR_MAX_LEVEL } from "@renown/game-data";
import type { CSSProperties } from "react";

import { BadgeStill } from "../badge-3d/badge-model-3d";
import { badgeModelName } from "../badge-3d/badge-models";
import { formatNumber, Meter } from "./shared";

import "../../styles/levels.css";

/** The Collector level badge: a book-plate seal in Collector's red with the
 * level on it. At level 50 it turns Australium. */
export function CollectorLevelSeal({
	level,
	size = 72,
}: {
	level: number;
	size?: number;
}) {
	return (
		<span
			className="cl-seal"
			data-top={level >= COLLECTOR_MAX_LEVEL}
			style={{ "--size": `${size}px` } as CSSProperties}
		>
			<b>{level}</b>
		</span>
	);
}

/** The Collector level, its bar to the next level, and the next title. */
export function CollectorLevelCard({
	collected,
	compact = false,
	level,
	total,
}: {
	collected: number;
	compact?: boolean;
	level: CollectorLevelState;
	total: number;
}) {
	const top = level.need === 0;
	const size = compact ? 56 : 72;
	const seal = <CollectorLevelSeal level={level.level} size={size} />;
	// The seal's 3D model still (#263) from level 1 on.
	const model =
		level.level >= 1
			? badgeModelName({ kind: "collector", level: level.level })
			: null;
	return (
		<div className="cl-card" data-compact={compact}>
			{model ? <BadgeStill fallback={seal} name={model} size={size} /> : seal}
			<div className="cl-card__text">
				<p className="cl-card__title">
					Collector level <b>{level.level}</b>
					{level.title ? <em>{level.title}</em> : null}
				</p>
				<Meter max={top ? 1 : level.need} value={top ? 1 : level.into} />
				<p className="cl-card__line">
					{top
						? `${formatNumber(level.points)} Collector points. The Book has nothing left to give.`
						: `${formatNumber(level.into)} / ${formatNumber(level.need)} points to level ${level.level + 1}`}
				</p>
				{compact ? null : (
					<p className="cl-card__line">
						{collected} of {total} collected
						{level.milestone
							? ` · Level ${level.milestone.level}: ${level.milestone.reward}`
							: ""}
					</p>
				)}
			</div>
		</div>
	);
}
