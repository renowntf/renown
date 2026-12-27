// The modifier pools each playlist rolls from, and the roll. Used by
// playlist-window.ts, not part of the public API.

import { BOT_MULTIPLIER_FAMILY, offeredPoolEntries } from "./bot-multiplier";
import { cycleItem } from "./lib/rotation-calendar";
import { modifiersClash } from "./modifier-clash";
import type { ModifierId } from "./playlist-types";

/** A pool entry: a modifier, or the Bot Multiplier family (one entry for all
 * nine levels; the level is rolled when the family is picked). */
export type ModifierPoolEntry = ModifierId | typeof BOT_MULTIPLIER_FAMILY;
// No Charge Surge in Blitz or Elite Ops: charged robots roll in Expeditions
// only (they would change timed clears by luck), so it would do nothing there.
//
// A pool may hold any number of entries: pickModifiers starts every window on
// another one until all had a turn. modifier-clash.test.ts checks it.
export const BLITZ_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"glass_cannon",
	"low_gravity",
	"bloodlust",
	"double_xp",
	"x10",
	"crits_only",
	"instant_respawn",
	"big_and_tiny",
	"class_wars",
	"fast_hands",
	"randomizer",
	"grappling_hooks",
	"mannpower",
	"odd_jobs",
	BOT_MULTIPLIER_FAMILY,
];
/** Missions roll one of these on Saturdays and Sundays only. Big Squad
 * (up to 10 mercs) is a modifier like any other: no playlist runs it in
 * every window, so a team is 6 unless the window rolls it. */
export const MISSIONS_WEEKEND_POOL: readonly ModifierPoolEntry[] = [
	"big_squad",
	BOT_MULTIPLIER_FAMILY,
];
/** Expeditions roll one of these every other day, at the run's start.
 * Haunted (skeletons and Halloween bosses), Field Respawn (respawn where
 * you fell), Spell Drops (random spell books on the map) and Wild Magic
 * (endless random spells) are rolled here only. */
export const EXPEDITIONS_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"big_squad",
	"haunted",
	"field_respawn",
	"spell_drops",
	"wild_magic",
	"fog",
	"fast_hands",
	"randomizer",
	"grappling_hooks",
	"mannpower",
	"odd_jobs",
	BOT_MULTIPLIER_FAMILY,
];
// No Randomizer here: a mission this hard needs a squad that picks its classes.
export const ELITE_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"glass_cannon",
	"low_gravity",
	"bloodlust",
	"hardcore",
	"fog",
	"crits_only",
	"class_wars",
	"fast_hands",
	"grappling_hooks",
	"mannpower",
	"odd_jobs",
	BOT_MULTIPLIER_FAMILY,
];

/** How many entries the first pick moves on per window: the first of these that
 * does not divide the pool. They are primes, so every entry comes first once
 * before any comes first again. */
const WINDOW_STEPS = [3, 5, 7, 11, 13] as const;

/** `count` different entries of the pool for a window index, never two that
 * clash (modifier-clash.ts). The index counts the windows that roll, one by one.
 * A family that is held back is left out of the pool first. */
export function pickModifiers(
	entries: readonly ModifierPoolEntry[],
	index: number,
	count: number
): readonly ModifierPoolEntry[] {
	const pool = offeredPoolEntries(entries);
	const picked: ModifierPoolEntry[] = [];
	const wanted = Math.min(count, pool.length);
	const windowStep = WINDOW_STEPS.find((size) => pool.length % size !== 0) ?? 1;
	// The steps can miss entries of a pool, so the whole pool comes last: a
	// window still gets its count when the steps only land on clashes.
	const order = [
		...pool.map((_, step) =>
			cycleItem(pool, index * windowStep + step * 2 + step * step)
		),
		...pool,
	];
	for (const modifier of order) {
		const taken = picked.some(
			(entry) => entry === modifier || modifiersClash(entry, modifier)
		);
		if (picked.length < wanted && !taken) {
			picked.push(modifier);
		}
	}
	return picked;
}
