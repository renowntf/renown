// Where a merc stands on each weapon: the rank, the next step, and TF2's
// Strange rank for its main count.

import { TF2_STRANGE_RANKS } from "./tf2-weapons.generated";
import type { WeaponCarried, WeaponCarriedEntry } from "./weapon-carried";
import type { WeaponCounts } from "./weapon-counters";
import type { WeaponStep } from "./weapon-items";
import type { Tf2StrangeRank } from "./weapon-mastery";
import {
	type WeaponMasteryDefinition,
	weaponMasteryDefinition,
} from "./weapon-steps";

export const WEAPON_STRANGE_RANKS: readonly Tf2StrangeRank[] =
	TF2_STRANGE_RANKS;

/** TF2's Strange rank name for a count: 0 is "Strange", 8,500 "Hale's Own". */
export function strangeRankName(count: number): string {
	let name = WEAPON_STRANGE_RANKS[0]?.name ?? "Strange";
	for (const rank of WEAPON_STRANGE_RANKS) {
		if (count >= rank.from) {
			name = rank.name;
		}
	}
	return name;
}

export interface WeaponMasteryProgress {
	/** Ranks done, 0 to 5. Each step needs the ones before it. */
	rank: number;
	/** Progress on the next rank's step, 0 to its goal. 0 at Rank V. */
	progress: number;
	/** The next step's goal, 0 at Rank V. */
	goal: number;
	/** The Strange rank's name, from the weapon's main count. */
	strange: string;
	/** The main count itself. */
	strangeCount: number;
}

/**
 * Where a merc stands on one weapon, from their lifetime counts. A step
 * counts from the start, so a merc who already has 600 kills with it reaches
 * the kill ranks at once when the giants step is done. `carried` is what an
 * item's older rules already earned (weapon-carried.ts): it adds to each
 * step, and to the Strange count. A rank it holds is never taken back
 * (weapon-kept.ts), and the next step goes on from there.
 */
export function weaponProgress(
	definition: WeaponMasteryDefinition,
	counts: WeaponCounts,
	carried?: WeaponCarriedEntry
): WeaponMasteryProgress {
	const done = (step: WeaponStep, index: number): number =>
		(counts[step.counter] ?? 0) + (carried?.steps[index] ?? 0);
	let rank = Math.min(carried?.rank ?? 0, definition.steps.length);
	while (rank < definition.steps.length) {
		const next = definition.steps[rank] as WeaponStep;
		if (done(next, rank) < next.goal) {
			break;
		}
		rank += 1;
	}
	const next = definition.steps[rank];
	const strangeCount =
		(counts[definition.strangeCounter] ?? 0) + (carried?.strange ?? 0);
	return {
		goal: next?.goal ?? 0,
		progress: next ? Math.min(next.goal, done(next, rank)) : 0,
		rank,
		strange: strangeRankName(strangeCount),
		strangeCount,
	};
}

/** A merc's lifetime counts, by weapon id. */
export type WeaponCountsById = Readonly<Record<string, WeaponCounts>>;

/** Where a merc stands on each weapon with any count. */
export type WeaponMasterySnapshot = Readonly<
	Record<string, WeaponMasteryProgress>
>;

export function weaponMasterySnapshot(
	counts: WeaponCountsById,
	carried: WeaponCarried = {}
): WeaponMasterySnapshot {
	const out: Record<string, WeaponMasteryProgress> = {};
	for (const [id, weaponCounts] of Object.entries(counts)) {
		const definition = weaponMasteryDefinition(id);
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
