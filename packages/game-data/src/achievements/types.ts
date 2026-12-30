// The shape of an achievement coin, its four metals and its categories.
// The coins themselves are in the category files next to this one; the
// index is achievements.ts. Keep this folder the same in both worktrees.

import type { CatalogStatKey } from "../mvm-stats";

export type AchievementTierId = "gravel" | "bronze" | "silver" | "australium";

export interface AchievementTierDefinition {
	id: AchievementTierId;
	label: string;
	/** XP paid the moment the coin is struck in this metal. */
	xp: number;
}

export const ACHIEVEMENT_TIERS: readonly AchievementTierDefinition[] = [
	{ id: "gravel", label: "Gravel", xp: 100 },
	{ id: "bronze", label: "Bronze", xp: 250 },
	{ id: "silver", label: "Silver", xp: 500 },
	{ id: "australium", label: "Australium", xp: 1000 },
];

export type AchievementCategoryId =
	| "wrecking"
	| "team"
	| "objective"
	| "runs"
	| "economy"
	| "survival"
	| "classes"
	| "collecting";

export const ACHIEVEMENT_CATEGORIES: readonly {
	blurb: string;
	id: AchievementCategoryId;
	label: string;
}[] = [
	{
		blurb: "Every robot, giant, Tank and Sentry Buster you put down.",
		id: "wrecking",
		label: "Robot wrecking",
	},
	{
		blurb: "Heals, revives, buildings and the help you give the team.",
		id: "team",
		label: "Support",
	},
	{
		blurb: "Bombs sent back, points taken and side objectives done.",
		id: "objective",
		label: "Objective",
	},
	{
		blurb: "Missions cleared, waves held and the hours you put in.",
		id: "runs",
		label: "Missions and runs",
	},
	{
		blurb: "Credits picked up and Expedition hauls taken home.",
		id: "economy",
		label: "Economy",
	},
	{
		blurb: "The punishment you soak up and the deep runs you live through.",
		id: "survival",
		label: "Survival",
	},
	{
		blurb: "Class levels, the weapons of each class, prestige and stars.",
		id: "classes",
		label: "Classes",
	},
	{
		blurb: "What you have filled in the Collector's Book.",
		id: "collecting",
		label: "Collecting",
	},
];

/** Where an achievement reads its number. */
export type AchievementSource =
	| { kind: "stat"; stat: CatalogStatKey; scale?: number }
	| { kind: "career-level" }
	| { kind: "missions-cleared" }
	| { kind: "map-stamps" }
	| { kind: "medals" }
	| { kind: "robots-logged" }
	| { kind: "spells" }
	/** One class's level, 1 to 50 (levels.ts). */
	| { kind: "class-level"; classId: string }
	/** The levels of one class's weapons with any XP, added up. */
	| { kind: "quartermaster"; classId: string }
	/** Career prestige, 0 to 7. */
	| { kind: "prestige" }
	/** The most season stars in one season. */
	| { kind: "season-stars" };

/** The picture in the middle of the coin. */
export type AchievementEmblem =
	| { kind: "robot"; icon: string }
	| { kind: "art"; src: string }
	| { kind: "mark"; mark: "book" | "clock" | "stamp" };

/** The four goals, Gravel to Australium, in the source's own unit. */
export type AchievementGoals = readonly [number, number, number, number];

export interface AchievementDefinition {
	category: AchievementCategoryId;
	emblem: AchievementEmblem;
	goals: AchievementGoals;
	id: string;
	name: string;
	/** The task when the goal is 1, where {n} would read badly. */
	once?: string;
	/** What to do, with {n} for the goal: "Destroy {n} robots". */
	task: string;
	/** The unit after a number: "robots". */
	unit: string;
	/** The unit after a goal of 1: "robot". */
	unitOne?: string;
	source: AchievementSource;
	/** The title the Australium coin also pays, shown under your name. */
	title: string;
}

export const robot = (icon: string): AchievementEmblem => ({
	icon,
	kind: "robot",
});
export const art = (src: string): AchievementEmblem => ({ kind: "art", src });
export const stat = (
	key: CatalogStatKey,
	scale?: number
): AchievementSource => ({
	kind: "stat",
	scale,
	stat: key,
});
