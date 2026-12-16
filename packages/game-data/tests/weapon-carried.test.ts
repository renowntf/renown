import { describe, expect, test } from "bun:test";

import {
	addWeaponCounts,
	DEFAULT_TUNABLES,
	type TunableValues,
	WEAPON_COUNTERS,
	WEAPON_JOB_COUNTERS,
	WEAPON_MASTERY,
	WEAPONS,
	type WeaponCounts,
	weaponBoard,
	weaponCarriedWith,
	weaponLevelEntry,
	weaponMasterySnapshotWith,
} from "../src/index";

// What a merc's items earned before their steps counted the item's own job
// (#64) is kept. Example counts only.

function standing(
	id: string,
	old: WeaponCounts,
	since: WeaponCounts = {},
	paid: readonly string[] = [],
	values: TunableValues = DEFAULT_TUNABLES
) {
	const carried = weaponCarriedWith({ [id]: old }, paid, values);
	return weaponMasterySnapshotWith(
		{ [id]: addWeaponCounts(old, since) },
		values,
		carried
	)[id];
}

describe("progress from the older item rules", () => {
	test("ranks, the share of the next step and the Strange count stay", () => {
		// 600 robots and 10 of 25 giants carried: Rank II, 40% of Rank III.
		const targe = standing("chargin-targe", { worn: 600, wornGiants: 10 });
		expect(targe).toMatchObject({
			goal: 250,
			progress: 100,
			rank: 2,
			strangeCount: 600,
		});
		// New charges count on top of it.
		expect(
			standing("chargin-targe", { worn: 600, wornGiants: 10 }, { uses: 40 })
		).toMatchObject({ progress: 140, rank: 2, strangeCount: 640 });
		expect(
			standing("chargin-targe", { worn: 600, wornGiants: 10 }, { uses: 150 })
				?.rank
		).toBe(3);
	});

	test("every finished item stays at its rank, whatever its new steps are", () => {
		const old = { clears: 15, worn: 4000, wornGiants: 25 };
		let items = 0;
		for (const entry of WEAPON_MASTERY) {
			const carried = weaponCarriedWith({ [entry.weapon.id]: old }, []);
			if (entry.track === "item" || entry.track === "banner") {
				items += 1;
				expect([entry.weapon.id, standing(entry.weapon.id, old)?.rank]).toEqual([
					entry.weapon.id,
					5,
				]);
			} else if (entry.weapon.id !== "gloves-of-running-urgently") {
				expect(carried).toEqual({});
			}
		}
		expect(items).toBe(38);
		expect(standing("gloves-of-running-urgently", old)?.rank).toBe(5);
	});

	test("a banner keeps the better of its two older tracks, step by step", () => {
		expect(standing("buff-banner", { clears: 4, worn: 600 })?.rank).toBe(2);
		expect(standing("buff-banner", { clears: 5, worn: 600 })?.rank).toBe(3);
		const blown = standing("buff-banner", {
			charges: 60,
			clears: 3,
			worn: 90,
		});
		// Three of five clears is 150 of 250 allies.
		expect(blown).toMatchObject({
			goal: 250,
			progress: 150,
			rank: 2,
			strangeCount: 60,
		});
	});

	test("what the new count already holds is not counted twice", () => {
		// 50 robots carried is half of Rank I; 10 of them were its own kills.
		expect(
			standing("short-circuit", { kills: 10, worn: 50 })
		).toMatchObject({ goal: 25, progress: 13, rank: 0, strangeCount: 50 });
		expect(
			standing("short-circuit", { kills: 10, worn: 50 }, { kills: 5 })
		).toMatchObject({ progress: 18, strangeCount: 55 });
	});

	test("a rank that was paid is never taken back", () => {
		const paid = [
			"weapon:wrench:1",
			"weapon:wrench:3",
			"weapon:wrench:2",
			"quartermaster:engineer",
			"broken",
		];
		expect(standing("wrench", { worn: 5 }, {}, paid)?.rank).toBe(3);
	});

	test("goals an admin set are the ones the progress is carried to", () => {
		const values: TunableValues = {
			...DEFAULT_TUNABLES,
			weaponMastery: {
				...DEFAULT_TUNABLES.weaponMastery,
				stepGoals: { gunboats: [10, 20, 600, 700, 5000] },
			},
		};
		expect(
			standing("gunboats", { worn: 500, wornGiants: 5 }, {}, [], values)
		).toMatchObject({ goal: 600, progress: 120, rank: 2 });
	});

	test("the weapon level and its board read the older Strange count", () => {
		const counts = { gunboats: { uses: 20, worn: 900 } };
		const carried = weaponCarriedWith({ gunboats: { worn: 900 } }, []);
		const entry = weaponLevelEntry(
			"gunboats",
			counts.gunboats,
			undefined,
			carried.gunboats?.strange
		);
		expect(entry.strangeCount).toBe(920);
		expect(entry.counts).toEqual(counts.gunboats);
		const [row] = weaponBoard(
			[
				{
					displayName: "Example",
					steamId: "76561198000000001",
					weaponCarried: carried,
					weaponCounts: counts,
				},
			],
			"gunboats"
		);
		expect(row).toMatchObject({
			mainCount: 20,
			mainCounter: "uses",
			strange: entry.strange,
		});
	});

	test("the counters a game server knows end with the items' jobs", () => {
		expect(WEAPON_COUNTERS.length).toBeGreaterThanOrEqual(WEAPON_JOB_COUNTERS);
		expect(WEAPON_COUNTERS.slice(12, WEAPON_JOB_COUNTERS)).toEqual([
			"allies",
			"uses",
			"covered",
			"saves",
			"blocked",
			"boosted",
			"sentryKills",
			"repaired",
		]);
		expect(WEAPONS.length).toBe(WEAPON_MASTERY.length);
	});
});
