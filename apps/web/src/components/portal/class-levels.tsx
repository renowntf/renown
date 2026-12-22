"use client";

// Class and weapon levels on the Loadout: a thin level bar and the level on
// each class tile, and a weapon's level in a badge next to its Strange rank.
// Its number turns bronze, silver or gold at weapon level 10, 20, 30.
// Everything hides while the API has no levels answer.

import type { LevelsAnswer, WeaponLevelEntry } from "@renown/game-data";
import type { CSSProperties, ReactNode } from "react";

import {
	levelShare,
	masteryRing,
	ringLabel,
	ringTone,
	weaponLevelOf,
} from "../levels-view";
import { LevelBadge as SiteLevelBadge } from "../level-badge";
import { useLevels } from "../use-levels";
import { formatNumber } from "./shared";

import "../../styles/class-levels.css";

function fill(share: number): CSSProperties {
	return { "--ml-fill": `${Math.round(share * 100)}%` } as CSSProperties;
}

/** A class or weapon level in the site's one level badge; the number's
 * metal shows ring 10, 20 or 30 reached. */
export function LevelBadge({
	className,
	level,
	ring = 0,
	size = "md",
}: {
	className?: string;
	level: number;
	ring?: number;
	size?: "lg" | "md" | "sm" | "xs";
}) {
	return (
		<SiteLevelBadge
			className={className}
			level={level}
			size={size}
			tone={ringTone(ring) ?? "none"}
		/>
	);
}

/** A thin bar of the way into a level. */
export function LevelBar({
	bar,
	gold = false,
}: {
	bar: { maxed: boolean; xpForLevel: number; xpIntoLevel: number };
	gold?: boolean;
}) {
	const share = levelShare(bar);
	return (
		<span
			aria-label={`${Math.round(share * 100)}% of the level`}
			className="ml-bar"
			data-gold={gold || bar.maxed}
			role="img"
			style={fill(share)}
		>
			<i />
		</span>
	);
}

/** On a Loadout class tile, its one mark: the class level and its bar. The
 * number's metal is the mastery rank, so the two never stand side by side as
 * "20 III". Without a levels answer the rank's own tag stands instead. */
export function ClassLevelMark({
	authenticated,
	children,
	classId,
	rank,
}: {
	authenticated: boolean;
	/** The rank's tag, for a class with no level to show. */
	children: ReactNode;
	classId: string;
	rank: number;
}) {
	const answer = useLevels(authenticated);
	const entry = answer?.classes.find((item) => item.classId === classId);
	if (!entry) {
		return children;
	}
	return (
		<>
			<span
				aria-hidden="true"
				className="ml-tile__bar"
				data-maxed={entry.maxed}
				style={fill(levelShare(entry))}
			>
				<i />
			</span>
			<LevelBadge
				className="ml-tile__level"
				level={entry.level}
				ring={masteryRing(rank)}
				size="xs"
			/>
		</>
	);
}

/** The words for a weapon's level: "Level 23 · Silver ring · 1,200 XP to 24". */
export function weaponLevelTitle(entry: WeaponLevelEntry): string {
	const ring = ringLabel(entry.ring);
	const next = entry.maxed
		? "Top level"
		: `${formatNumber(entry.xpToNext)} XP to level ${entry.level + 1}`;
	return [`Level ${entry.level}`, ring, next].filter(Boolean).join(" · ");
}

/** Next to a weapon's Strange name on the Loadout: its level and ring. */
export function WeaponLevelTag({
	answer,
	classId,
	weaponId,
}: {
	answer: LevelsAnswer | null;
	classId: string;
	weaponId: string;
}) {
	if (!answer) {
		return null;
	}
	const entry = weaponLevelOf(answer, classId, weaponId);
	const title = weaponLevelTitle(entry);
	return (
		<span aria-label={title} className="ml-wtag" role="img" title={title}>
			<LevelBadge level={entry.level} ring={entry.ring} size="sm" />
		</span>
	);
}
