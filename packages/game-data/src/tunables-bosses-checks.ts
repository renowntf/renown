// The checks of Admin's boss layer: ids that name a boss, orders and pins of
// the right cadence, and every fight an edit builds by the community goal
// rules (validateCommunityGoal), built on a sample week and season.

import {
	type CommunityGoalCadence,
	type CommunityGoalDefinition,
	validateCommunityGoal,
} from "./community-goals";
import type {
	CommunitySeasonWindow,
	RotationBoss,
} from "./community-goals-rotation-config";
import {
	communitySeasonWindowAt,
	communityWeekWindowAt,
} from "./community-goals-rotation-windows";
import { DEFAULT_COMMUNITY_GOALS } from "./community-goals-smissmas";
import { MVM_MISSIONS } from "./mvm-missions";
import { MVM_ROBOTS } from "./mvm-robots";
import { applyBossPatch } from "./tunables-bosses-patch";
import {
	BOSS_CADENCES,
	bossRotationHooks,
	builtInRoster,
	forcedBossGoal,
	fullRoster,
	rotationBossId,
} from "./tunables-bosses-roster";
import type { BossOverrides, CustomBoss } from "./tunables-bosses-types";
import type { TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";

/** A week and a season the checks build each boss in. */
const SAMPLE_WEEK = "2027-03-09T00:00:00.000Z";
const SAMPLE_SEASON: CommunitySeasonWindow = communitySeasonWindowAt(
	"2027-03-10T00:00:00.000Z"
);

const KNOWN = {
	missionIds: MVM_MISSIONS.map((mission) => mission.id),
	robotIds: MVM_ROBOTS.map((robot) => robot.id),
};

/** The fight one rotation or custom boss builds, with Admin's layer. */
export function buildRotationBossGoal(
	boss: RotationBoss,
	cadence: CommunityGoalCadence,
	overrides: BossOverrides | null | undefined,
	values: TunableValues = DEFAULT_TUNABLES,
	at: { season?: CommunitySeasonWindow; week?: Date | number | string } = {}
): CommunityGoalDefinition {
	return forcedBossGoal(
		boss,
		cadence,
		bossRotationHooks(overrides, values),
		{},
		at.week ?? SAMPLE_WEEK,
		() => at.season ?? SAMPLE_SEASON
	);
}

function isWeekStart(day: string): boolean {
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(day) &&
		communityWeekWindowAt(`${day}T12:00:00.000Z`).startsAt.slice(0, 10) === day
	);
}

/**
 * What is wrong with Admin's boss layer, as lines for the admin form. Empty
 * when it is fine. Ids must name a boss; orders and pins must name a boss of
 * their cadence; and every fight an edit builds must pass the community
 * goal rules (validateCommunityGoal).
 */
export function bossOverridesProblems(
	overrides: BossOverrides,
	listed: readonly CommunityGoalDefinition[] = DEFAULT_COMMUNITY_GOALS,
	values: TunableValues = DEFAULT_TUNABLES
): string[] {
	const problems: string[] = [];
	const builtIn = new Map<string, CommunityGoalCadence>();
	for (const cadence of BOSS_CADENCES) {
		for (const boss of builtInRoster(cadence)) {
			builtIn.set(rotationBossId(boss), cadence);
		}
	}
	const listedById = new Map(listed.map((goal) => [goal.id, goal]));
	const customs = new Map<string, CustomBoss>();
	for (const custom of overrides.custom ?? []) {
		if (customs.has(custom.id)) {
			problems.push(`Custom boss ${custom.id} twice`);
		}
		if (builtIn.has(custom.id) || listedById.has(custom.id)) {
			problems.push(`Custom boss ${custom.id} has the id of a built-in boss`);
		}
		customs.set(custom.id, custom);
	}
	const cadenceOf = (id: string) => builtIn.get(id) ?? customs.get(id)?.cadence;
	for (const id of Object.keys(overrides.bosses ?? {})) {
		if (!(builtIn.has(id) || customs.has(id) || listedById.has(id))) {
			problems.push(`Unknown boss ${id}`);
		}
	}
	for (const cadence of BOSS_CADENCES) {
		const order = overrides.order?.[cadence] ?? [];
		if (new Set(order).size !== order.length) {
			problems.push(`The ${cadence} order names a boss twice`);
		}
		for (const id of order) {
			if (cadenceOf(id) !== cadence) {
				problems.push(
					`The ${cadence} order names ${id}, which is not a ${cadence} rotation boss`
				);
			}
		}
	}
	const pinned = new Set<string>();
	for (const pin of overrides.pins ?? []) {
		const key = `${pin.cadence}:${pin.at}`;
		if (pinned.has(key)) {
			problems.push(
				`Two bosses pinned to the same ${pin.cadence === "weekly" ? "week" : "season"} ${pin.at}`
			);
		}
		pinned.add(key);
		if (pin.cadence === "weekly" && !isWeekStart(pin.at)) {
			problems.push(
				`Pin ${pin.at}: a week is named by the day it starts, a Tuesday (YYYY-MM-DD)`
			);
		}
		if (pin.cadence === "season" && !/^(0|[1-9]\d{0,3})$/.test(pin.at)) {
			problems.push(`Pin ${pin.at}: a season is named by its number`);
		}
		if (cadenceOf(pin.bossId) !== pin.cadence) {
			problems.push(
				`Pin ${pin.at}: ${pin.bossId} is not a ${pin.cadence} rotation boss`
			);
		}
	}
	if (problems.length > 0) {
		return problems;
	}
	// The fights the edits build, by the community goal rules.
	const check = (id: string, goal: CommunityGoalDefinition) => {
		for (const problem of validateCommunityGoal(goal, KNOWN)) {
			problems.push(`Boss ${id}: ${problem}`);
		}
	};
	for (const cadence of BOSS_CADENCES) {
		for (const boss of fullRoster(cadence, overrides)) {
			const id = rotationBossId(boss);
			if (overrides.bosses?.[id]?.patch || customs.has(id)) {
				check(id, buildRotationBossGoal(boss, cadence, overrides, values));
			}
		}
	}
	for (const [id, override] of Object.entries(overrides.bosses ?? {})) {
		const goal = listedById.get(id);
		if (goal && override.patch) {
			check(id, applyBossPatch(goal, override.patch));
		}
	}
	return problems;
}
