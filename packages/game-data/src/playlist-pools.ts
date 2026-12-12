// The modifier pools each playlist rolls from, and the roll. Used by
// playlist-window.ts, not part of the public API.

import { BOT_MULTIPLIER_FAMILY, offeredPoolEntries } from "./bot-multiplier";
import { cycleItem } from "./lib/rotation-calendar";
import type { PlaylistId } from "./playlist-ids";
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
/** Missions roll one of these on Saturdays and Sundays only. */
export const MISSIONS_WEEKEND_POOL: readonly ModifierPoolEntry[] = [
	BOT_MULTIPLIER_FAMILY,
];
/** Expeditions roll one of these every other day, at the run's start.
 * Haunted (skeletons and Halloween bosses) and Field Respawn (respawn where
 * you fell) are rolled here only. */
export const EXPEDITIONS_MODIFIER_POOL: readonly ModifierPoolEntry[] = [
	"haunted",
	"field_respawn",
	BOT_MULTIPLIER_FAMILY,
];
/**
 * Playlists that run Big Squad (7 to 10 mercs) in every window. Elite Ops
 * runs it every other day on top of its two rolled modifiers; Blitz never
 * does, so it stays a stock team of 6.
 */
export const BIG_SQUAD_ALWAYS: readonly PlaylistId[] = [
	"missions",
	"expeditions",
	"raid",
	"escort",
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
