// Progression rules with the admin tunables in force: class mastery XP,
// level numbers, achievement coins, weapon mastery and the Collector level.

import {
	COLLECTOR_MILESTONES,
	type CollectorLevelState,
} from "./collector-level";
import type { LevelTuning } from "./levels";
import type { TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";
import { carryWeapons, type WeaponCarried } from "./weapon-carried";
import { weaponGoalsBefore } from "./weapon-goals-before";
import { type WeaponKeptRanks, weaponRanksUnder } from "./weapon-kept";
import {
	type WeaponCountsById,
	type WeaponMasterySnapshot,
	weaponProgress,
} from "./weapon-progress";
import { WEAPON_MILESTONES } from "./weapon-ranks";
import {
	type WeaponMasteryDefinition,
	weaponMasteryDefinition,
} from "./weapon-steps";
import { type WeaponStrike, weaponStrike } from "./weapon-strikes";

/** Class mastery XP for a rank key ("pyro:3", "grand:1"). */
export function classMasteryXp(
	key: string,
	values: TunableValues = DEFAULT_TUNABLES
): number | undefined {
	const [classId, rankText] = key.split(":");
	if (classId === "grand") {
		return values.classMastery.grandXp;
	}
	return values.classMastery.rankXp[Number(rankText) - 1];
}

/** The level rules' numbers in force (levels.ts LevelTuning). */
export function levelTuningWith(
	values: TunableValues = DEFAULT_TUNABLES
): LevelTuning {
	return values.levels;
}

/** An achievement coin's XP for a metal tier (0 Gravel to 3 Australium). */
export function achievementTierXp(
	tier: number,
	values: TunableValues = DEFAULT_TUNABLES
): number | undefined {
	return values.achievements.tierXp[tier];
}

function withGoals(
	definition: WeaponMasteryDefinition,
	goals: readonly number[]
): WeaponMasteryDefinition {
	return {
		...definition,
		steps: definition.steps.map((step, index) => ({
			...step,
			goal: goals[index] ?? step.goal,
		})),
	};
}

/** A weapon's mastery steps with the goals an admin set for it. */
function tunedWeaponDefinition(id: string, values: TunableValues) {
	const definition = weaponMasteryDefinition(id);
	const goals = values.weaponMastery.stepGoals[id];
	return definition && goals ? withGoals(definition, goals) : definition;
}

/**
 * The ranks a merc had reached before the goals were raised (#216), under
 * the goals an admin set where there are any. See weapon-kept.ts.
 */
export function weaponRanksBeforeWith(
	counts: WeaponCountsById,
	paid: readonly string[],
	carried: WeaponCarried | null,
	values: TunableValues = DEFAULT_TUNABLES
): WeaponKeptRanks {
	return weaponRanksUnder(counts, paid, carried, (id) => {
		const definition = weaponMasteryDefinition(id);
		return (
			definition &&
			withGoals(
				definition,
				values.weaponMastery.stepGoals[id] ?? weaponGoalsBefore(definition)
			)
		);
	});
}

/**
 * What a merc's items earned under the older rules, in the steps in force
 * (weapon-carried.ts). `paid` is every rank key a game server paid.
 */
export function weaponCarriedWith(
	counts: WeaponCountsById,
	paid: readonly string[],
	values: TunableValues = DEFAULT_TUNABLES
): WeaponCarried {
	return carryWeapons(counts, paid, (id) => tunedWeaponDefinition(id, values));
}

/** weaponMasterySnapshot, with the step goals in force. */
export function weaponMasterySnapshotWith(
	counts: WeaponCountsById,
	values: TunableValues = DEFAULT_TUNABLES,
	carried: WeaponCarried = {}
): WeaponMasterySnapshot {
	const out: Record<string, ReturnType<typeof weaponProgress>> = {};
	for (const [id, weaponCounts] of Object.entries(counts)) {
		const definition = tunedWeaponDefinition(id, values);
		if (!definition) {
			continue;
		}
		const progress = weaponProgress(definition, weaponCounts, carried[id]);
		if (
			progress.rank > 0 ||
			progress.progress > 0 ||
			progress.strangeCount > 0
		) {
			out[id] = progress;
		}
	}
	return out;
}

/** weaponStrike, with the XP and milestone titles in force. */
export function weaponStrikeWith(
	key: string,
	values: TunableValues = DEFAULT_TUNABLES
): WeaponStrike | null {
	const strike = weaponStrike(key);
	if (!strike) {
		return null;
	}
	const parts = key.split(":");
	const tuning = values.weaponMastery;
	if (parts[0] === "weapon") {
		return { ...strike, xp: tuning.rankXp[Number(parts[2]) - 1] ?? strike.xp };
	}
	if (parts[0] === "quartermaster") {
		return { ...strike, xp: tuning.quartermasterXp };
	}
	const index = WEAPON_MILESTONES.findIndex(
		(milestone) => milestone.count === Number(parts[1])
	);
	const title = tuning.milestoneTitles[index] ?? strike.title;
	return {
		...strike,
		name: title,
		title,
		xp: tuning.milestoneXp[index] ?? strike.xp,
	};
}

/** Collector points to go from a level to the next. */
export function collectorLevelCostWith(
	level: number,
	values: TunableValues = DEFAULT_TUNABLES
): number {
	const tuning = values.collectorLevel;
	return tuning.costBase + tuning.costStep * (Math.max(1, level) - 1);
}

/** collectorLevel, on the level curve in force. */
export function collectorLevelWith(
	points: number,
	values: TunableValues = DEFAULT_TUNABLES
): CollectorLevelState {
	const top = values.collectorLevel.maxLevel;
	const total = Math.max(0, Math.floor(points));
	let level = 1;
	let left = total;
	while (level < top && left >= collectorLevelCostWith(level, values)) {
		left -= collectorLevelCostWith(level, values);
		level += 1;
	}
	const atTop = level >= top;
	const reached = COLLECTOR_MILESTONES.filter((entry) => entry.level <= level);
	return {
		into: atTop ? 0 : left,
		level,
		milestone:
			COLLECTOR_MILESTONES.find((entry) => entry.level > level) ?? null,
		need: atTop ? 0 : collectorLevelCostWith(level, values),
		points: total,
		title: reached.at(-1)?.title ?? null,
	};
}

/** The Collector points table (COLLECTOR_POINTS' shape) in force. */
export function collectorPointsWith(values: TunableValues = DEFAULT_TUNABLES) {
	const tuning = values.collectorLevel;
	const [robot = 0, support = 0, giant = 0, tank = 0, boss = 0] =
		tuning.robotPoints;
	return {
		grade: tuning.gradePoints,
		imprint: tuning.imprintPoints,
		medal: tuning.medalPoints,
		robot: { boss, giant, robot, support, tank },
		spell: tuning.spellPoints,
		stamp: tuning.stampPoints,
		stampComplete: tuning.stampCompletePoints,
		token: tuning.tokenPoints,
	};
}
