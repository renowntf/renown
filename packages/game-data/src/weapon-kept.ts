// The weapon ranks a merc keeps when goals go up. A rank is read from
// lifetime counts, so a higher goal would take back a rank already reached.
// Two things hold it: the ranks a merc had reached under the goals from
// before (#216), which the API puts on record once per merc
// (weapon-mastery-store.ts), and every rank a game server paid.

import {
	carryWeapons,
	paidWeaponRanks,
	type WeaponCarried,
	type WeaponCarriedEntry,
} from "./weapon-carried";
import { type WeaponCountsById, weaponProgress } from "./weapon-progress";
import type { WeaponMasteryDefinition } from "./weapon-steps";

/** The rank kept on each weapon, by weapon id. Weapons at 0 are left out. */
export type WeaponKeptRanks = Readonly<Record<string, number>>;

/**
 * The ranks a merc has under the goals `definitionOf` gives. `carried` is
 * what their items earned before (#64) when that is on record, else null.
 */
export function weaponRanksUnder(
	counts: WeaponCountsById,
	paid: readonly string[],
	carried: WeaponCarried | null,
	definitionOf: (id: string) => WeaponMasteryDefinition | undefined
): WeaponKeptRanks {
	const earned = carried ?? carryWeapons(counts, paid, definitionOf);
	const out: Record<string, number> = {};
	for (const [id, weaponCounts] of Object.entries(counts)) {
		const definition = definitionOf(id);
		if (!definition) {
			continue;
		}
		const { rank } = weaponProgress(definition, weaponCounts, earned[id]);
		if (rank > 0) {
			out[id] = rank;
		}
	}
	return out;
}

/** `carried` with each weapon's kept or paid rank, the higher one. */
export function withKeptWeaponRanks(
	carried: WeaponCarried,
	kept: WeaponKeptRanks,
	paid: readonly string[]
): WeaponCarried {
	const out: Record<string, WeaponCarriedEntry> = { ...carried };
	const ranks = [...Object.entries(kept), ...paidWeaponRanks(paid)];
	for (const [id, rank] of ranks) {
		const entry = out[id] ?? { steps: [], strange: 0 };
		out[id] = { ...entry, rank: Math.max(entry.rank ?? 0, rank) };
	}
	return out;
}
