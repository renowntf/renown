// Community goals rotation: what every rotation boss shares, sized for the
// mission clears it expects. Damage sources, orders, the featured-mission
// order, sabotage bulletins and the weekly vote. Not re-exported.

import { damageSource } from "./community-goals-authoring";
import type { CommunityStat } from "./community-goals-counters";
import type {
	CommunityDamageSource,
	CommunityObjectiveTemplate,
	CommunitySabotageTemplate,
	CommunityVoteOption,
} from "./community-goals-definition";

/** The damage sources, `featured` missions a week drawn from `pool`. */
export function rotationSources(
	featured: number,
	pool: readonly string[]
): CommunityDamageSource[] {
	return [
		damageSource(
			"missions",
			"missionsCompleted",
			1000,
			"Missions cleared",
			"cleared",
			["mission", "missions"]
		),
		damageSource(
			"featured",
			"missionsCompleted",
			1000,
			"Featured mission clears",
			"cleared",
			["featured mission", "featured missions"],
			{ rotate: { count: featured, pool } }
		),
		damageSource("waves", "wavesCleared", 60, "Waves cleared", "cleared", [
			"wave",
			"waves",
		]),
		damageSource("robots", "robotsKilled", 2, "Robots destroyed", "destroyed", [
			"robot",
			"robots",
		]),
		damageSource(
			"giants",
			"giantsKilled",
			15,
			"Giants destroyed",
			"destroyed",
			["giant", "giants"]
		),
		damageSource(
			"tanks",
			"tanksDestroyed",
			60,
			"Tanks destroyed",
			"destroyed",
			["Tank", "Tanks"]
		),
		damageSource(
			"busters",
			"sentryBustersDestroyed",
			20,
			"Sentry Busters stopped",
			"stopped",
			["Sentry Buster", "Sentry Busters"]
		),
		damageSource("resets", "bombResets", 10, "Bomb resets", "reset the bomb", [
			"time",
			"times",
		]),
		damageSource("revives", "revives", 8, "Teammates revived", "revived", [
			"teammate",
			"teammates",
		]),
		damageSource(
			"credits",
			"creditsCollected",
			0.02,
			"Credits collected",
			"collected",
			["credit", "credits"]
		),
		damageSource(
			"duty",
			"dutyPunches",
			100,
			"Daily duty punches",
			"punched in",
			["time", "times"]
		),
		damageSource(
			"contracts",
			"contractsCompleted",
			150,
			"Contracts completed",
			"completed",
			["contract", "contracts"]
		),
	];
}

/** Orders, sized for `clears` mission clears a week and a boss of `hp`. */
export function rotationOrders(
	clears: number,
	hp: number
): CommunityObjectiveTemplate[] {
	const g = (per100: number) =>
		Math.max(1, Math.round((per100 * clears) / 100));
	const share = (value: number) => Math.round(hp * value);
	const order = (
		id: string,
		stat: CommunityStat,
		per100: number,
		title: string,
		extra: Partial<CommunityObjectiveTemplate> = {}
	): CommunityObjectiveTemplate => ({
		damageOnDone: share(0.03),
		dueAfterHours: 144,
		goal: g(per100),
		// A missed order repairs more than a filled one deals: skipping the
		// orders costs the community.
		healOnMiss: share(0.04),
		id,
		stat,
		title,
		...extra,
	});
	return [
		order("tank-hunt", "tanksDestroyed", 60, "Stop {goal} Tanks"),
		order(
			"buster-duty",
			"sentryBustersDestroyed",
			80,
			"Stop {goal} Sentry Busters"
		),
		order("giant-slaying", "giantsKilled", 400, "Destroy {goal} giants"),
		order("bomb-resets", "bombResets", 150, "Reset the bomb {goal} times"),
		order("revives", "revives", 200, "Revive {goal} teammates"),
		order(
			"expedition-waves",
			"wavesCleared",
			80,
			"Clear {goal} Expedition waves",
			{
				scope: "expeditions",
			}
		),
		order(
			"roll-call",
			"dutyPunches",
			60,
			"Punch in on daily duty {goal} times",
			{
				dueAfterHours: 168,
			}
		),
		order("paperwork", "contractsCompleted", 60, "Complete {goal} contracts", {
			dueAfterHours: 168,
		}),
		order("payday", "creditsCollected", 300_000, "Collect {goal} credits"),
	];
}

/** The featured-mission order, one mission of `pool` each week. */
export function rotationFeaturedOrder(
	clears: number,
	hp: number,
	pool: readonly string[]
): CommunityObjectiveTemplate {
	return {
		damageOnDone: Math.round(hp * 0.04),
		dueAfterHours: 120,
		goal: Math.max(1, Math.round((8 * clears) / 100)),
		healOnMiss: Math.round(hp * 0.06),
		id: "featured-clears",
		missionPool: pool,
		stat: "missionsCompleted",
		title: "Clear {mission} {goal} times",
	};
}

export function rotationSabotage(
	clears: number,
	hp: number
): CommunitySabotageTemplate[] {
	const g = (per100: number) =>
		Math.max(1, Math.round((per100 * clears) / 100));
	// Unstopped sabotage also leaves the repairs it bought behind.
	const healOnMiss = Math.round(hp * 0.05);
	return [
		{
			bulletin:
				"Gray Mann's engineers are on overtime. Repairs run double until the community clears {goal} Expedition waves, with a bonus patch-up if they finish the shift.",
			damageOnDone: 0,
			dueAfterHours: 72,
			goal: g(40),
			healOnMiss,
			id: "overtime",
			opensAfterHours: 24,
			regenMultiplier: 2,
			scope: "expeditions",
			stat: "wavesCleared",
			title: "Clear {goal} Expedition waves",
		},
		{
			bulletin:
				"A Mann Co. supply truck went missing near the front. Repairs run double until the community destroys {goal} giants, and if it gets through, the parts go on the robot.",
			damageOnDone: 0,
			dueAfterHours: 96,
			goal: g(150),
			healOnMiss,
			id: "supply-truck",
			opensAfterHours: 48,
			regenMultiplier: 2,
			stat: "giantsKilled",
			title: "Destroy {goal} giants",
		},
	];
}

export const ROTATION_VOTE: readonly CommunityVoteOption[] = [
	{
		damageMultiplier: 1.2,
		id: "overclocked",
		line: "Every hit lands 20% harder, but Gray Mann's repair crew works twice as fast.",
		name: "Overclocked",
		regenMultiplier: 2,
	},
	{
		damageMultiplier: 0.9,
		id: "cut-the-power",
		line: "No repairs at all, but in the dark every hit lands 10% softer.",
		name: "Cut the Power",
		regenMultiplier: 0,
	},
	{
		damageMultiplier: 1.1,
		id: "mann-co-funding",
		line: "Mann Co. pays for better ammunition: 10% harder hits, a quarter faster repairs.",
		name: "Mann Co. Funding",
		regenMultiplier: 1.25,
	},
	{
		damageMultiplier: 1,
		id: "union-break",
		line: "The repair crew takes a union break. Repairs run at half speed; nothing else changes.",
		name: "Union Break",
		regenMultiplier: 0.5,
	},
	{
		damageMultiplier: 1.35,
		id: "double-shift",
		line: "Everybody hits 35% harder. So does the repair crew: triple speed.",
		name: "Double Shift",
		regenMultiplier: 3,
	},
];
