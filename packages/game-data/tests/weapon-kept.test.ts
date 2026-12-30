import { describe, expect, test } from "bun:test";

import {
	DEFAULT_TUNABLES,
	type TunableValues,
	WEAPON_MASTERY,
	type WeaponCountsById,
	weaponCarriedWith,
	weaponGoalsBefore,
	weaponMasterySnapshotWith,
	weaponRanksBeforeWith,
	weaponRanksHeld,
	withKeptWeaponRanks,
} from "../src/index";

// Goals went up (#216): every rank and count from before stays. Example
// counts only.

function standing(
	counts: WeaponCountsById,
	kept = weaponRanksBeforeWith(counts, [], null),
	paid: readonly string[] = [],
	values: TunableValues = DEFAULT_TUNABLES
) {
	return weaponMasterySnapshotWith(
		counts,
		values,
		withKeptWeaponRanks(weaponCarriedWith(counts, paid, values), kept, paid)
	);
}

describe("weapon ranks from before the goals went up", () => {
	test("no goal is lower than it was", () => {
		for (const entry of WEAPON_MASTERY) {
			const before = weaponGoalsBefore(entry);
			expect(before).toHaveLength(entry.steps.length);
			for (const [index, step] of entry.steps.entries()) {
				expect([entry.weapon.id, step.goal]).toEqual([
					entry.weapon.id,
					Math.max(step.goal, before[index] ?? Number.POSITIVE_INFINITY),
				]);
			}
		}
	});

	test("every weapon at Rank V under the goals before is still there", () => {
		const counts: Record<string, Record<string, number>> = {};
		for (const entry of WEAPON_MASTERY) {
			const before = weaponGoalsBefore(entry);
			const reached: Record<string, number> = {};
			for (const [index, step] of entry.steps.entries()) {
				reached[step.counter] = Math.max(
					reached[step.counter] ?? 0,
					before[index] ?? 0
				);
			}
			counts[entry.weapon.id] = reached;
		}
		const snapshot = standing(counts);
		for (const entry of WEAPON_MASTERY) {
			const id = entry.weapon.id;
			expect([id, snapshot[id]?.rank]).toEqual([id, 5]);
		}
		expect(weaponRanksHeld(snapshot)).toContain("quartermaster:soldier");
	});

	test("a kept rank goes on to the next goal with all its counts", () => {
		// 300 kills were Rank II; the next step is the new one, for giants.
		const counts = { "direct-hit": { giants: 20, kills: 300 } };
		expect(standing(counts)["direct-hit"]).toMatchObject({
			goal: 75,
			progress: 20,
			rank: 2,
			strangeCount: 300,
		});
		// The same counts from a merc who began under the new goals.
		expect(standing(counts, {})["direct-hit"]).toMatchObject({
			goal: 750,
			progress: 300,
			rank: 1,
		});
	});

	test("a rank that was paid stays, whatever is on record", () => {
		const counts = { "direct-hit": { kills: 60 } };
		expect(
			standing(counts, {}, ["weapon:direct-hit:1", "broken"])["direct-hit"]
		).toMatchObject({ goal: 750, progress: 60, rank: 1 });
	});

	test("goals an admin set did not change, so they are the ones before", () => {
		const values: TunableValues = {
			...DEFAULT_TUNABLES,
			weaponMastery: {
				...DEFAULT_TUNABLES.weaponMastery,
				stepGoals: { "direct-hit": [100, 400, 50, 200, 3000] },
			},
		};
		const counts = { "direct-hit": { kills: 60 } };
		expect(weaponRanksBeforeWith(counts, [], null)).toEqual({
			"direct-hit": 1,
		});
		expect(weaponRanksBeforeWith(counts, [], null, values)).toEqual({});
	});
});
