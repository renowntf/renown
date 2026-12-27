// Charged robot mastery: each charged robot tier (Overcharged, Australium,
// Cursed) has a mastery track of its own, with the same five ranks, order, XP
// and Rank V title as class mastery (class-mastery.ts). Each step counts the
// robots of that tier a merc destroyed, assisted or damaged, as any class.
// The plugin's `charge` filter on renown_robot_destroyed names the tier.
//
// Charged robots only come in Expeditions (robot-charge.ts), so nothing
// counts anywhere else.
//
// How the targets were chosen: from how rare each tier is in the plugin
// (renown/charge.inc). At wave 1, and in every Expedition playlist, 11 in 100
// robots come charged; of those 85 in 100 are Overcharged, 12 Australium and
// 3 Cursed. So one robot in 11 is Overcharged, one in 76 Australium and one
// in 303 Cursed. Rank V asks for the same work on each track, about 10,600
// robots at that rate:
//   1,000 Overcharged x 10.7 = 10,700
//   140 Australium    x 75.8 = 10,600
//   35 Cursed         x 303  = 10,600
// The ranks below it ask for about 2.5, 10, 25 and 50 in 100 of that. Rank I
// of Cursed is one robot: that alone is a find. Later waves (up to 28 in 100)
// and Overcharge Storm (three times as many) make every track faster.

import {
	type ChargeMasteryId,
	CLASS_MASTERY,
	type MasteryStep,
	type MasteryTrackDefinition,
} from "./class-mastery";
import { ROBOT_CHARGE_CLASSES } from "./robot-charge";
import { ROBOT_DESTROYED_EVENT } from "./robot-events";

/** The filter of renown_robot_destroyed that names the robot's tier. */
export const ROBOT_CHARGE_FILTER = "charge";

/** Robots of a tier to destroy for Rank I to V; see the top of this file. */
export const CHARGE_MASTERY_GOALS = {
	chaos: [1, 4, 9, 18, 35],
	megacharged: [5, 15, 35, 70, 140],
	overcharged: [25, 100, 250, 500, 1000],
} as const satisfies Record<
	ChargeMasteryId,
	readonly [number, number, number, number, number]
>;

export type ChargeMasteryDefinition = MasteryTrackDefinition<ChargeMasteryId>;

function tierLabel(id: ChargeMasteryId): string {
	return ROBOT_CHARGE_CLASSES.find((entry) => entry.id === id)?.label ?? id;
}

function tierTrack(
	id: ChargeMasteryId,
	pitch: string
): ChargeMasteryDefinition {
	const label = tierLabel(id);
	const step = (goal: number): MasteryStep => {
		const count = goal.toLocaleString("en-US");
		const robots = goal === 1 ? "robot" : "robots";
		return {
			event: ROBOT_DESTROYED_EVENT,
			filters: { [ROBOT_CHARGE_FILTER]: id },
			goal,
			task: `Destroy ${count} ${label} ${robots} in Expeditions`,
		};
	};
	const [first, second, third, fourth, fifth] = CHARGE_MASTERY_GOALS[id];
	return {
		id,
		label,
		pitch,
		steps: [step(first), step(second), step(third), step(fourth), step(fifth)],
	};
}

/** The three charged robot tracks, the most common tier first. */
export const CHARGE_MASTERY: readonly ChargeMasteryDefinition[] = [
	tierTrack("overcharged", "Bigger and tougher, and they arrive in numbers."),
	tierTrack("megacharged", "Gold plated, fast, and worth the ammunition."),
	tierTrack("chaos", "Two Curses each. Bring friends."),
];

/** Every mastery track: the nine classes, then the three charged tiers. */
export const MASTERY_TRACKS: readonly MasteryTrackDefinition[] = [
	...CLASS_MASTERY,
	...CHARGE_MASTERY,
];

const CHARGE_IDS = new Set<string>(CHARGE_MASTERY.map((entry) => entry.id));

/** Whether a mastery track id is a charged robot tier. */
export function isChargeMasteryId(id: string): id is ChargeMasteryId {
	return CHARGE_IDS.has(id);
}
