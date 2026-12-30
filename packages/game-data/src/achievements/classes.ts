// Classes: a coin per class for its class level, a Quartermaster coin per
// class for the levels of its weapons, and coins for prestige and season
// stars. The numbers are the ones levels.ts keeps.

import type { LevelsAnswer } from "../levels-answer";
import { LEVEL_CLASSES } from "../levels";
import { type AchievementDefinition, art } from "./types";

/** Class level goals: the class milestones' road, 10 to the top at 50. */
const CLASS_LEVEL_GOALS = [10, 25, 40, 50] as const;

/**
 * Quartermaster goals: a class's weapon levels added up (the Quartermaster
 * board's number). A class has 13 to 26 weapons of 30 levels each: 10 is a
 * couple of weapons in steady use, 150 is most of the arsenal well worn.
 */
const QUARTERMASTER_GOALS = [10, 30, 75, 150] as const;

/** Each class's coin name and Australium title, in TF2's voice. */
const CLASS_VOICE: Readonly<Record<string, { name: string; title: string }>> = {
	demoman: { name: "Ka-Boom Career", title: "Demolitions Expert" },
	engineer: { name: "Hard Hat Hours", title: "Head Engineer" },
	heavy: { name: "Who Touched Sasha?", title: "Heavy Weapons Guy" },
	medic: { name: "Doktor's Orders", title: "Herr Doktor" },
	pyro: { name: "Hudda Hudda Hooray", title: "Pyromancer" },
	scout: { name: "Grass Grows, Birds Fly", title: "Big Shot" },
	sniper: { name: "Steady Hand", title: "Bushman" },
	soldier: { name: "Maggot to Major", title: "Field Marshal" },
	spy: { name: "Right Behind You", title: "Saboteur" },
};

const CLASS_LEVEL_ACHIEVEMENTS = LEVEL_CLASSES.map(
	({ id, label }): AchievementDefinition => ({
		category: "classes",
		emblem: art(`/assets/tf2/class-${id}.png`),
		goals: CLASS_LEVEL_GOALS,
		id: `class-${id}`,
		name: CLASS_VOICE[id]?.name ?? `${label} Career`,
		source: { classId: id, kind: "class-level" },
		task: `Reach ${label} level {n}`,
		title: CLASS_VOICE[id]?.title ?? `${label} Career`,
		unit: `${label} level`,
	})
);

const QUARTERMASTER_ACHIEVEMENTS = LEVEL_CLASSES.map(
	({ id, label }): AchievementDefinition => ({
		category: "classes",
		emblem: art(`/assets/renown/items/token-${id}-elite.webp`),
		goals: QUARTERMASTER_GOALS,
		id: `quartermaster-${id}`,
		name: `${label} Quartermaster`,
		source: { classId: id, kind: "quartermaster" },
		task: `Raise your ${label} weapons to {n} levels in all`,
		title: `${label} Quartermaster`,
		unit: "weapon levels",
	})
);

export const CLASS_ACHIEVEMENTS: readonly AchievementDefinition[] = [
	...CLASS_LEVEL_ACHIEVEMENTS,
	...QUARTERMASTER_ACHIEVEMENTS,
	{
		category: "classes",
		emblem: art("/assets/tf2/casual-tier8.png"),
		goals: [1, 2, 4, 7],
		id: "back-to-basic-training",
		name: "Back to Basic Training",
		once: "Reach your first prestige",
		source: { kind: "prestige" },
		task: "Reach Prestige {n}",
		title: "Living Legend",
		unit: "prestige",
	},
	{
		category: "classes",
		emblem: art("/assets/renown/items/season-pass.webp"),
		goals: [1, 5, 10, 25],
		id: "overtime-pay",
		name: "Overtime Pay",
		once: "Earn a season star",
		source: { kind: "season-stars" },
		task: "Earn {n} season stars in one season",
		title: "Workaholic",
		unit: "stars",
		unitOne: "star",
	},
];

/** What the class coins are judged on. */
export interface LevelCoinNumbers {
	classLevels: Partial<Record<string, number>>;
	prestige: number;
	quartermaster: Partial<Record<string, number>>;
	seasonStars: number;
}

/** The class coins' numbers from a levels answer (levels-answer.ts). */
export function levelCoinNumbers(answer: LevelsAnswer): LevelCoinNumbers {
	const classLevels: Partial<Record<string, number>> = {};
	const quartermaster: Partial<Record<string, number>> = {};
	for (const entry of answer.classes) {
		// Level 1 is where everyone starts: only XP earns it.
		classLevels[entry.classId] = entry.totalXp > 0 ? entry.level : 0;
		quartermaster[entry.classId] = entry.weapons
			.filter((weapon) => weapon.totalXp > 0)
			.reduce((sum, weapon) => sum + weapon.level, 0);
	}
	return {
		classLevels,
		prestige: answer.prestige.prestige,
		quartermaster,
		seasonStars: answer.season.stars,
	};
}
