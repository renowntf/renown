// The modifier pools each playlist rolls from, and the roll. Used by
// playlist-window.ts, not part of the public API.

import { BOT_MULTIPLIER_FAMILY, offeredPoolEntries } from "./bot-multiplier";
import { cycleItem } from "./lib/rotation-calendar";
import type { ModifierId } from "./playlist-types";

/** A pool entry: a modifier, or the Bot Multiplier family (one entry for all
 * nine levels; the level is rolled when the family is picked). */
export type ModifierPoolEntry = ModifierId | typeof BOT_MULTIPLIER_FAMILY;
// No Charge Surge in Blitz or Elite Ops: charged robots roll in Expeditions
// only (they would change timed clears by luck), so it would do nothing there.
export const BLITZ_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"glass_cannon",
	"low_gravity",
	"bloodlust",
	"double_xp",
	"x10",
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
 * Haunted (skeletons and Halloween bosses), Spell Drops (random spell books
 * on the map) and Wild Magic (endless random spells) are rolled here only.
 * Field Respawn (respawn where you fell) is not rolled: an Expedition always
 * plays that way. */
export const EXPEDITIONS_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"big_squad",
	"haunted",
	"spell_drops",
	"wild_magic",
	BOT_MULTIPLIER_FAMILY,
];
export const ELITE_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"glass_cannon",
	"low_gravity",
	"bloodlust",
	"hardcore",
	BOT_MULTIPLIER_FAMILY,
];

/** `count` different entries of the pool for a window index. A family the
 * game server does not run is left out of the pool first. */
export function pickModifiers(
	entries: readonly ModifierPoolEntry[],
	index: number,
	count: number
): readonly ModifierPoolEntry[] {
	const pool = offeredPoolEntries(entries);
	const picked: ModifierPoolEntry[] = [];
	const wanted = Math.min(count, pool.length);
	for (let step = 0; picked.length < wanted && step < pool.length * 4; step++) {
		const modifier = cycleItem(pool, index * 3 + step * 2 + step * step);
		if (!picked.includes(modifier)) {
			picked.push(modifier);
		}
	}
	return picked;
}
