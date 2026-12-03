// Community goals: the Admin checks of a definition. Part of community-goals.ts, which re-exports it.

import {
	COMMUNITY_CLASSES,
	COMMUNITY_HOUR_MS,
	COMMUNITY_STATS,
	COMMUNITY_WEEK_MS,
} from "./community-goals-counters";
import type { CommunityGoalDefinition } from "./community-goals-definition";

// ---------- Admin checks ----------

/**
 * What is wrong with a definition, as lines for the admin form. Empty when
 * it is fine. Pass the roster and mission ids to check the names too.
 */
export function validateCommunityGoal(
	goal: CommunityGoalDefinition,
	known: { missionIds?: Iterable<string>; robotIds?: Iterable<string> } = {}
): string[] {
	const problems: string[] = [];
	const robots = known.robotIds ? new Set(known.robotIds) : null;
	const missions = known.missionIds ? new Set(known.missionIds) : null;
	const sourceIds = new Set(goal.sources.map((entry) => entry.id));
	const checkMission = (id: string, where: string) => {
		if (missions && !missions.has(id)) {
			problems.push(`${where}: no mission ${id}`);
		}
	};
	if (!goal.id.trim()) {
		problems.push("id is empty");
	}
	if (!goal.name.trim() || !goal.boss.name.trim()) {
		problems.push("name and boss name are needed");
	}
	if (robots && !robots.has(goal.boss.robotId)) {
		problems.push(`boss: no robot ${goal.boss.robotId}`);
	}
	const start = Date.parse(goal.startsAt);
	const end = Date.parse(goal.endsAt);
	if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
		problems.push("endsAt must be after startsAt");
	}
	if (!(Number.isFinite(goal.maxHp) && goal.maxHp > 0)) {
		problems.push("maxHp must be above 0");
	}
	if (!(Number.isFinite(goal.regenPerHour) && goal.regenPerHour >= 0)) {
		problems.push("regenPerHour cannot be negative");
	}
	if (goal.phases[0]?.at !== 1) {
		problems.push("the first phase must start at 1 (full health)");
	}
	goal.phases.forEach((phase, index) => {
		const name = `phase ${index + 1}`;
		const before = goal.phases[index - 1];
		if (before && phase.at >= before.at) {
			problems.push(`${name}: at must be below the phase before`);
		}
		if (!(phase.at > 0 && phase.at <= 1)) {
			problems.push(`${name}: at must be above 0, at most 1`);
		}
		if (!(phase.armor > 0 && phase.armor <= 1)) {
			problems.push(`${name}: armor must be above 0, at most 1`);
		}
		for (const id of Object.keys(phase.weakPoints ?? {})) {
			if (!sourceIds.has(id)) {
				problems.push(`${name}: weak point on no source ${id}`);
			}
		}
		if (phase.escort) {
			const guard = phase.escort;
			if (!guard.name.trim()) {
				problems.push(`${name}: escort needs a name`);
			}
			if (!(guard.hp > 0)) {
				problems.push(`${name}: escort needs hp above 0`);
			}
			if (!(guard.healPerHour >= 0 && guard.bonus >= 0)) {
				problems.push(
					`${name}: escort healPerHour and bonus cannot be negative`
				);
			}
			if (guard.sources.length === 0) {
				problems.push(`${name}: escort needs sources that hurt it`);
			}
			for (const id of guard.sources) {
				if (!sourceIds.has(id)) {
					problems.push(`${name}: escort on no source ${id}`);
				}
				// The escort stays into later phases, so their plates count too.
				const clash = goal.phases.findIndex(
					(later, at) => at >= index && later.plates?.sources.includes(id)
				);
				if (clash >= 0) {
					problems.push(
						clash === index
							? `${name}: source ${id} hits both the escort and the plates`
							: `${name}: source ${id} hits both the escort and the plates of phase ${clash + 1}`
					);
				}
			}
		}
		if (phase.plates) {
			if (!(phase.plates.hp > 0)) {
				problems.push(`${name}: plates need hp above 0`);
			}
			if (!(phase.plates.otherShare >= 0 && phase.plates.otherShare <= 1)) {
				problems.push(`${name}: plates otherShare must be 0 to 1`);
			}
			for (const id of phase.plates.sources) {
				if (!sourceIds.has(id)) {
					problems.push(`${name}: plates on no source ${id}`);
				}
			}
		}
	});
	const seenSources = new Set<string>();
	for (const source of goal.sources) {
		if (seenSources.has(source.id)) {
			problems.push(`source ${source.id} twice`);
		}
		seenSources.add(source.id);
		if (!(source.weight >= 0)) {
			problems.push(`source ${source.id}: weight cannot be negative`);
		}
		if (!COMMUNITY_STATS.includes(source.stat)) {
			problems.push(`source ${source.id}: no stat ${source.stat}`);
		}
		if (source.missionId) {
			checkMission(source.missionId, `source ${source.id}`);
		}
		for (const id of source.rotate?.pool ?? []) {
			checkMission(id, `source ${source.id}`);
		}
	}
	const orderIds = new Set<string>();
	for (const order of [
		...goal.objectives.pinned,
		...goal.objectives.pool,
		...(goal.sabotage?.pool ?? []),
	]) {
		if (orderIds.has(order.id)) {
			problems.push(`order ${order.id} twice`);
		}
		orderIds.add(order.id);
		if (!(order.goal > 0)) {
			problems.push(`order ${order.id}: goal must be above 0`);
		}
		if (order.title.includes("{mission}") && !order.missionPool?.length) {
			problems.push(`order ${order.id}: {mission} needs a missionPool`);
		}
		for (const id of order.missionPool ?? []) {
			checkMission(id, `order ${order.id}`);
		}
	}
	if (goal.objectives.perWeek > goal.objectives.pool.length) {
		problems.push("objectives.perWeek is more than the pool holds");
	}
	if (
		goal.sabotage &&
		!(goal.sabotage.chance >= 0 && goal.sabotage.chance <= 1)
	) {
		problems.push("sabotage.chance must be 0 to 1");
	}
	if (goal.vote && goal.vote.pool.length < 2) {
		problems.push("vote needs at least 2 options");
	}
	for (const cls of goal.classWeakPoint?.classes ?? []) {
		if (!(COMMUNITY_CLASSES as readonly string[]).includes(cls)) {
			problems.push(`classWeakPoint: no class ${cls}`);
		}
	}
	problems.push(...checkExtras(goal));
	for (const reward of goal.rewards) {
		if (reward.who === "top" && !(reward.top && reward.top > 0)) {
			problems.push(`reward ${reward.id}: who "top" needs top`);
		}
		if (
			reward.when === "early" &&
			!(reward.earlyHours && reward.earlyHours > 0)
		) {
			problems.push(`reward ${reward.id}: when "early" needs earlyHours`);
		}
		if (
			reward.when === "close" &&
			!(reward.closeShare && reward.closeShare > 0)
		) {
			problems.push(`reward ${reward.id}: when "close" needs closeShare`);
		}
	}
	return problems;
}

const WEEK_HOURS = COMMUNITY_WEEK_MS / COMMUNITY_HOUR_MS;

function isWhole(value: number, least: number): boolean {
	return Number.isInteger(value) && value >= least;
}

/** The checks for the optional parts: killstreak, Crit Hours, ÜberCharge,
 * Second Wind, counterattack, components and the resistant class. */
function checkExtras(goal: CommunityGoalDefinition): string[] {
	const problems: string[] = [];
	const isStat = (stat: string) =>
		(COMMUNITY_STATS as readonly string[]).includes(stat);
	const isClass = (cls: string) =>
		(COMMUNITY_CLASSES as readonly string[]).includes(cls);
	const streak = goal.killstreak;
	if (streak) {
		if (!(streak.stat === "damage" || isStat(streak.stat))) {
			problems.push(`killstreak: no stat ${streak.stat}`);
		}
		if (!(streak.min > 0)) {
			problems.push("killstreak: min must be above 0");
		}
		if (!(streak.step >= 0 && streak.max >= 0 && streak.step <= streak.max)) {
			problems.push(
				"killstreak: step and max cannot be negative, step at most max"
			);
		}
		if (
			streak.announceEvery !== undefined &&
			!isWhole(streak.announceEvery, 1)
		) {
			problems.push("killstreak: announceEvery must be a whole number from 1");
		}
	}
	const crit = goal.critHours;
	if (crit) {
		if (!(isWhole(crit.perWeek, 0) && isWhole(crit.hours, 1))) {
			problems.push(
				"critHours: perWeek and hours must be whole numbers, hours from 1"
			);
		}
		if (!(crit.multiplier >= 1)) {
			problems.push("critHours: multiplier must be at least 1");
		}
	}
	const uber = goal.uber;
	if (uber) {
		if (!(isWhole(uber.perWeek, 0) && isWhole(uber.hours, 1))) {
			problems.push(
				"uber: perWeek and hours must be whole numbers, hours from 1"
			);
		}
		if (!(uber.goal > 0)) {
			problems.push("uber: goal must be above 0");
		}
		if (!isStat(uber.stat)) {
			problems.push(`uber: no stat ${uber.stat}`);
		}
		if (uber.class !== undefined && !isClass(uber.class)) {
			problems.push(`uber: no class ${uber.class}`);
		}
		if (!uber.label.trim()) {
			problems.push("uber: label is empty");
		}
	}
	// Windows a week, each with an hour clear of the next.
	const hours =
		(crit ? crit.perWeek * (crit.hours + 1) : 0) +
		(uber ? uber.perWeek * (uber.hours + 1) : 0);
	if (hours > WEEK_HOURS) {
		problems.push("critHours and uber windows do not fit in a week");
	}
	const wind = goal.secondWind;
	if (wind) {
		if (!(wind.below > 0 && wind.below < wind.healTo && wind.healTo <= 1)) {
			problems.push(
				"secondWind: below must be above 0 and under healTo, healTo at most 1"
			);
		}
		if (
			wind.orderId !== undefined &&
			!goal.objectives.pinned.some((order) => order.id === wind.orderId)
		) {
			problems.push(`secondWind: no pinned order ${wind.orderId}`);
		}
	}
	const counter = goal.counterattack;
	if (counter && !(counter.minDamage > 0 && counter.heal >= 0)) {
		problems.push(
			"counterattack: minDamage must be above 0, heal not negative"
		);
	}
	if (goal.components) {
		if (goal.components.pool.length === 0) {
			problems.push("components: the pool is empty");
		}
		const seen = new Set<string>();
		for (const part of goal.components.pool) {
			if (seen.has(part.id)) {
				problems.push(`component ${part.id} twice`);
			}
			seen.add(part.id);
			if (!part.name.trim()) {
				problems.push(`component ${part.id}: name is empty`);
			}
			if (!isStat(part.stat)) {
				problems.push(`component ${part.id}: no stat ${part.stat}`);
			}
			if (!(part.goal > 0 && part.bonus >= 0)) {
				problems.push(
					`component ${part.id}: goal must be above 0, bonus not negative`
				);
			}
		}
	}
	const resist = goal.classResistance;
	if (resist) {
		if (resist.classes.length === 0) {
			problems.push("classResistance: needs a class");
		}
		for (const cls of resist.classes) {
			if (!isClass(cls)) {
				problems.push(`classResistance: no class ${cls}`);
			}
		}
		if (!(resist.multiplier >= 0 && resist.multiplier <= 1)) {
			problems.push("classResistance: multiplier must be 0 to 1");
		}
		if (goal.classWeakPoint && new Set(resist.classes).size < 2) {
			problems.push(
				"classResistance: needs 2 classes or more next to a class weak point"
			);
		}
	}
	return problems;
}
