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
// The roll moves 3 entries on per window, and Expeditions roll every second day,
// so a pool's number of offered entries must not be a multiple of 3 (nor of 2 in
// Expeditions): some would never come up. modifier-clash.test.ts checks it.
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
 * (endless random spells) are rolled here only. Only odd days roll, so the
 * number of entries has to be odd and no multiple of 3, or some never come. */
export const EXPEDITIONS_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"big_squad",
	"haunted",
	"field_respawn",
	"spell_drops",
	"wild_magic",
	"fog",
	"fast_hands",
	BOT_MULTIPLIER_FAMILY,
];
export const ELITE_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"glass_cannon",
	"low_gravity",
	"bloodlust",
	"hardcore",
	"fog",
	"crits_only",
	"class_wars",
	"fast_hands",
	BOT_MULTIPLIER_FAMILY,
];

/** `count` different entries of the pool for a window index, never two that
 * clash (modifier-clash.ts). A family the game server does not run is left out
 * of the pool first. */
export function pickModifiers(
	entries: readonly ModifierPoolEntry[],
	index: number,
	count: number
): readonly ModifierPoolEntry[] {
	const pool = offeredPoolEntries(entries);
	const picked: ModifierPoolEntry[] = [];
	const wanted = Math.min(count, pool.length);
	// The steps can miss entries of a pool, so the whole pool comes last: a
	// window still gets its count when the steps only land on clashes.
	const order = [
		...pool.map((_, step) =>
			cycleItem(pool, index * 3 + step * 2 + step * step)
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
