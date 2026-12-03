// Admin's boss roster: who a weekly or season round can pick (built-in
// bosses, Admin's own, the ones turned off), pins and a fixed order, and
// the hooks that run the community goal rotation through Admin's layer.

import {
	type CommunityGoalCadence,
	type CommunityGoalDefinition,
	communityRotation,
} from "./community-goals";
import {
	rotationSeasonGoal,
	rotationWeeklyGoal,
} from "./community-goals-rotation";
import type {
	CommunityRotationBosses,
	CommunityRotationOptions,
	CommunitySeasonWindow,
	RotationBoss,
} from "./community-goals-rotation-config";
import { ROTATION_SEASON_BOSSES } from "./community-goals-rotation-season-bosses";
import { ROTATION_WEEKLY_BOSSES } from "./community-goals-rotation-weekly-bosses";
import { applyBossPatch } from "./tunables-bosses-patch";
import type {
	BossOverrides,
	BossPatch,
	CustomBoss,
} from "./tunables-bosses-types";
import type { TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";

/** Both cadences, weekly first, as the roster and the checks list them. */
export const BOSS_CADENCES = ["weekly", "season"] as const;

/** A boss's id: Admin's for its own, the robot's for a built-in one. */
export function rotationBossId(
	boss: Pick<RotationBoss, "id" | "robotId">
): string {
	return boss.id ?? boss.robotId;
}

/** The boss of a roster with this id, if there is one. */
export function findRosterBoss(
	roster: readonly RotationBoss[],
	id: string
): RotationBoss | undefined {
	return roster.find((boss) => rotationBossId(boss) === id);
}

export function customAsRotation(custom: CustomBoss): RotationBoss {
	return {
		...(custom.badges ? { badges: custom.badges } : {}),
		epithet: custom.epithet,
		flavour: custom.flavour,
		id: custom.id,
		kit: custom.kit,
		name: custom.name,
		phaseLine: custom.phaseLine,
		phaseName: custom.phaseName,
		robotId: custom.robotId,
		title: custom.title,
		weak: custom.weak,
		weakMultiplier: custom.weakMultiplier,
	};
}

export function builtInRoster(
	cadence: CommunityGoalCadence
): readonly RotationBoss[] {
	return cadence === "weekly" ? ROTATION_WEEKLY_BOSSES : ROTATION_SEASON_BOSSES;
}

/** Every boss a cadence can pick: built-in first, then Admin's own. */
export function fullRoster(
	cadence: CommunityGoalCadence,
	overrides: BossOverrides | null | undefined
): RotationBoss[] {
	return [
		...builtInRoster(cadence),
		...(overrides?.custom ?? [])
			.filter((custom) => custom.cadence === cadence)
			.map(customAsRotation),
	];
}

export function isEnabled(
	boss: RotationBoss,
	overrides: BossOverrides | null | undefined
): boolean {
	const id = rotationBossId(boss);
	const custom = overrides?.custom?.find((entry) => entry.id === id);
	if (custom && custom.enabled === false) {
		return false;
	}
	return overrides?.bosses?.[id]?.enabled !== false;
}

/** The week's Tuesday (YYYY-MM-DD) or the season's number, as a pin names it. */
function pinKey(
	cadence: CommunityGoalCadence,
	round: number,
	startsAt: string
): string {
	return cadence === "weekly" ? startsAt.slice(0, 10) : String(round);
}

/** True when Admin changed who a cadence can pick. */
function rosterChanged(
	cadence: CommunityGoalCadence,
	overrides: BossOverrides | null | undefined
): boolean {
	if (!overrides) {
		return false;
	}
	return (
		(overrides.order?.[cadence]?.length ?? 0) > 0 ||
		(overrides.custom ?? []).some(
			(custom) => custom.cadence === cadence && custom.enabled !== false
		) ||
		builtInRoster(cadence).some((boss) => !isEnabled(boss, overrides))
	);
}

const PICK_SEEDS: Readonly<Record<CommunityGoalCadence, string>> = {
	season: "renown-rotation:season-boss",
	weekly: "renown-rotation:weekly-boss",
};

/**
 * The boss of a round with Admin's roster: a pin first, then the fixed
 * order, then the rotation's own draw over the bosses that are on. With
 * nothing changed it answers undefined, and the rotation draws as before.
 */
export function pickRotationBoss(
	overrides: BossOverrides | null | undefined,
	cadence: CommunityGoalCadence,
	round: number,
	startsAt: string
): RotationBoss | undefined {
	const roster = fullRoster(cadence, overrides);
	const key = pinKey(cadence, round, startsAt);
	const pin = overrides?.pins?.find(
		(entry) => entry.cadence === cadence && entry.at === key
	);
	const pinned = pin && findRosterBoss(roster, pin.bossId);
	if (pinned) {
		return pinned;
	}
	if (!rosterChanged(cadence, overrides)) {
		return undefined;
	}
	const at = Math.max(0, Math.floor(round));
	const order = overrides?.order?.[cadence] ?? [];
	if (order.length > 0) {
		const listed = order
			.map((id) => findRosterBoss(roster, id))
			.filter(
				(boss): boss is RotationBoss =>
					boss !== undefined && isEnabled(boss, overrides)
			);
		return listed.length > 0 ? listed[at % listed.length] : undefined;
	}
	const on = roster.filter((boss) => isEnabled(boss, overrides));
	if (on.length === 0) {
		return undefined;
	}
	const id = communityRotation(
		on.map(rotationBossId),
		1,
		PICK_SEEDS[cadence],
		at + 1
	)[at]?.[0];
	return on.find((boss) => rotationBossId(boss) === id) ?? on[0];
}

/** The patch Admin keeps for a boss: its override's, or its own if custom. */
function patchOf(
	id: string,
	overrides: BossOverrides | null | undefined
): BossPatch | undefined {
	const custom = overrides?.custom?.find((entry) => entry.id === id);
	const own = overrides?.bosses?.[id]?.patch;
	if (custom?.patch && own) {
		return { ...custom.patch, ...own };
	}
	return own ?? custom?.patch;
}

/**
 * The hooks the rotation runs Admin's layer through, or undefined when
 * nothing is changed (the rotation then builds exactly what it did before).
 */
export function bossRotationHooks(
	overrides: BossOverrides | null | undefined,
	values: TunableValues = DEFAULT_TUNABLES
): CommunityRotationBosses | undefined {
	const sizing = values.communityGoals;
	const defaults = DEFAULT_TUNABLES.communityGoals;
	const sized =
		sizing.weeklyClears !== defaults.weeklyClears ||
		sizing.seasonClears !== defaults.seasonClears ||
		sizing.damagePerClear !== defaults.damagePerClear ||
		sizing.repairShare !== defaults.repairShare;
	const touched =
		overrides &&
		(Object.keys(overrides.bosses ?? {}).length > 0 ||
			(overrides.custom ?? []).length > 0 ||
			(overrides.pins ?? []).length > 0 ||
			(overrides.order?.weekly ?? []).length > 0 ||
			(overrides.order?.season ?? []).length > 0);
	if (!(sized || touched)) {
		return undefined;
	}
	return {
		edit: (goal, boss) =>
			applyBossPatch(goal, patchOf(rotationBossId(boss), overrides)),
		pick: (cadence, round, startsAt) =>
			pickRotationBoss(overrides, cadence, round, startsAt),
		...(sized ? { sizing: { ...sizing } } : {}),
	};
}

/**
 * The fight one boss builds when it is forced into a round, with Admin's
 * hooks over `options`: on the week of `week`, or the season `season()`.
 */
export function forcedBossGoal(
	boss: RotationBoss,
	cadence: CommunityGoalCadence,
	hooks: CommunityRotationBosses | undefined,
	options: CommunityRotationOptions,
	week: Date | number | string,
	season: () => CommunitySeasonWindow
): CommunityGoalDefinition {
	const forced: CommunityRotationOptions = {
		...options,
		bosses: { ...hooks, pick: () => boss },
	};
	return cadence === "weekly"
		? rotationWeeklyGoal(week, forced)
		: rotationSeasonGoal(season(), forced);
}

/** The listed goals (the Smissmas set, or Admin's list) with Admin's edits. */
export function withListedBossOverrides(
	goals: readonly CommunityGoalDefinition[],
	overrides: BossOverrides | null | undefined
): readonly CommunityGoalDefinition[] {
	const bosses = overrides?.bosses;
	if (!bosses || Object.keys(bosses).length === 0) {
		return goals;
	}
	return goals.map((goal) => {
		const override = bosses[goal.id];
		if (!override) {
			return goal;
		}
		const patched = applyBossPatch(goal, override.patch);
		return override.enabled === undefined
			? patched
			: { ...patched, enabled: override.enabled };
	});
}

/** The goal list and rotation options with Admin's boss layer. */
export function withBossOverrides(
	goals: readonly CommunityGoalDefinition[],
	options: CommunityRotationOptions,
	overrides: BossOverrides | null | undefined,
	values: TunableValues = DEFAULT_TUNABLES
): {
	goals: readonly CommunityGoalDefinition[];
	options: CommunityRotationOptions;
} {
	const hooks = bossRotationHooks(overrides, values);
	return {
		goals: withListedBossOverrides(goals, overrides),
		options: hooks ? { ...options, bosses: hooks } : options,
	};
}
