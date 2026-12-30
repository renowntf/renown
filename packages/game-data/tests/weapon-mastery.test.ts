import { describe, expect, test } from "bun:test";

import {
	addWeaponCounts,
	clampWeaponCounts,
	ITEM_STEPS,
	isWeaponId,
	masteredDefindexes,
	QUARTERMASTER_XP,
	sharedMeleeDefindexes,
	stockMeleeOfClass,
	strangeRankName,
	WEAPON_IDS,
	WEAPON_MASTERY,
	WEAPON_MILESTONES,
	WEAPON_RANKS,
	WEAPON_REPORT_CAPS,
	WEAPONS,
	weaponById,
	weaponForDefindex,
	weaponMasteryDefinition,
	weaponMasterySnapshot,
	weaponProgress,
	weaponRanksHeld,
	weaponsOfClass,
	weaponStrike,
	weaponTitles,
	weaponTrack,
} from "../src/index";

function definition(id: string) {
	const found = weaponMasteryDefinition(id);
	if (!found) throw new Error(`missing ${id}`);
	return found;
}

describe("weapon mastery roster", () => {
	test("the ids kept apart from the roster are the roster's own", () => {
		expect(WEAPON_IDS).toEqual(WEAPONS.map((weapon) => weapon.id));
		expect(isWeaponId("direct-hit")).toBe(true);
		expect(isWeaponId("golden-wrench")).toBe(false);
		expect(isWeaponId(18)).toBe(false);
	});

	test("every weapon has five steps with goals that never go down", () => {
		expect(WEAPONS.length).toBeGreaterThanOrEqual(150);
		expect(WEAPON_MASTERY).toHaveLength(WEAPONS.length);
		expect(WEAPON_RANKS).toHaveLength(5);
		for (const entry of WEAPON_MASTERY) {
			expect(entry.steps).toHaveLength(5);
			for (const step of entry.steps) {
				expect(step.goal).toBeGreaterThan(0);
				expect(step.task).not.toContain("—");
			}
			// Steps on the same counter rise, so an earlier one is never harder.
			const byCounter = new Map<string, number>();
			for (const step of entry.steps) {
				const prior = byCounter.get(step.counter) ?? 0;
				expect(step.goal).toBeGreaterThan(prior);
				byCounter.set(step.counter, step.goal);
			}
		}
	});

	test("a class's own stock Shotgun and Pistol count", () => {
		for (const defindex of [9, 10, 11, 12]) {
			expect(weaponForDefindex(defindex)?.id).toBe("shotgun");
		}
		expect(weaponForDefindex(22)?.id).toBe("pistol");
		expect(weaponForDefindex(23)?.id).toBe("pistol");
	});

	test("a Frying Pan counts for the stock melee of its class", () => {
		expect(sharedMeleeDefindexes()).toContain(264);
		expect(sharedMeleeDefindexes()).not.toContain(199);
		expect(stockMeleeOfClass("scout").id).toBe("bat");
		expect(stockMeleeOfClass("soldier").id).toBe("shovel");
		expect(stockMeleeOfClass("engineer").id).toBe("wrench");
		expect(stockMeleeOfClass("spy").id).toBe("knife");
	});

	test("ids are unique and every class has weapons", () => {
		const ids = new Set(WEAPONS.map((weapon) => weapon.id));
		expect(ids.size).toBe(WEAPONS.length);
		for (const cls of [
			"scout",
			"soldier",
			"pyro",
			"demoman",
			"heavy",
			"engineer",
			"medic",
			"sniper",
			"spy",
		] as const) {
			expect(weaponsOfClass(cls).length).toBeGreaterThanOrEqual(10);
		}
	});

	test("variants fold into the weapon they copy", () => {
		// Festive Rocket Launcher (658) and the Original's id stay apart.
		expect(weaponForDefindex(18)?.id).toBe("rocket-launcher");
		expect(weaponForDefindex(658)?.id).toBe("rocket-launcher");
		expect(weaponForDefindex(205)?.id).toBe("rocket-launcher");
		expect(weaponForDefindex(127)?.id).toBe("direct-hit");
		expect(weaponForDefindex(30_000)).toBeUndefined();
		const all = masteredDefindexes();
		expect(all).toContain(658);
		expect(new Set(all).size).toBe(all.length);
	});

	test("a banner is mastered by blowing it, never by robots destroyed (#64)", () => {
		for (const id of ["buff-banner", "battalions-backup", "concheror"]) {
			const banner = definition(id);
			expect(banner.track).toBe("banner");
			expect(banner.strangeCounter).toBe("charges");
			const counters = banner.steps.map((step) => step.counter);
			expect(counters).toContain("allies");
			expect(counters).not.toContain("worn");
			expect(counters).not.toContain("wornGiants");
			expect(counters).not.toContain("kills");
			const blows = banner.steps
				.filter((step) => step.counter === "charges")
				.map((step) => step.goal);
			expect(blows).toEqual([...blows].sort((a, b) => a - b));
			expect(new Set(blows).size).toBe(blows.length);
		}
		expect(definition("buff-banner").steps[0]?.task).toBe(
			"Blow the Buff Banner 30 times"
		);
	});

	test("no weapon is mastered by robots destroyed while it is carried (#64)", () => {
		for (const entry of WEAPON_MASTERY) {
			for (const step of entry.steps) {
				expect(["worn", "wornGiants", "clears"]).not.toContain(step.counter);
				expect(step.task).not.toContain("{n}");
				expect(step.task).not.toContain("equipped");
			}
		}
	});

	test("an item that cannot kill has its own steps, and every item is real", () => {
		const helpers = new Set([
			"tf_wearable",
			"tf_wearable_demoshield",
			"tf_wearable_razorback",
			"tf_weapon_builder",
			"tf_weapon_invis",
			"tf_weapon_jar",
			"tf_weapon_jar_gas",
			"tf_weapon_jar_milk",
			"tf_weapon_laser_pointer",
			"tf_weapon_lunchbox",
			"tf_weapon_lunchbox_drink",
			"tf_weapon_parachute",
			"tf_weapon_pda_engineer_build",
			"tf_weapon_rocketpack",
			"tf_weapon_sapper",
		]);
		for (const entry of WEAPON_MASTERY) {
			if (helpers.has(entry.weapon.itemClass)) {
				expect([entry.weapon.id, entry.track]).toEqual([
					entry.weapon.id,
					"item",
				]);
				const counters = entry.steps.map((step) => step.counter);
				expect(counters).not.toContain("kills");
			}
		}
		for (const id of ITEM_STEPS.keys()) {
			expect([id, weaponById(id)?.id]).toEqual([id, id]);
		}
	});

	test("tracks fit the weapon", () => {
		expect(weaponTrack(definition("medi-gun").weapon)).toBe("medigun");
		expect(weaponTrack(definition("buff-banner").weapon)).toBe("banner");
		expect(weaponTrack(definition("chargin-targe").weapon)).toBe("item");
		expect(weaponTrack(definition("invis-watch").weapon)).toBe("item");
		expect(
			weaponTrack(definition("gloves-of-running-urgently").weapon)
		).toBe("melee");
		expect(weaponTrack(definition("knife").weapon)).toBe("primary");
		expect(weaponTrack(definition("bat").weapon)).toBe("melee");
		expect(weaponTrack(definition("shotgun").weapon)).toBe("secondary");
		expect(definition("sniper-rifle").steps[3]?.counter).toBe("headshots");
		expect(definition("knife").steps[3]?.counter).toBe("backstabs");
		expect(definition("kritzkrieg").steps[3]?.counter).toBe("charges");
	});
});

describe("weapon progress", () => {
	test("ranks need the steps in order", () => {
		const direct = definition("direct-hit");
		// 1,500 kills but no giants: stuck at Rank II.
		expect(weaponProgress(direct, { kills: 1500 }).rank).toBe(2);
		const giants = weaponProgress(direct, { giants: 90, kills: 1500 });
		expect(giants.rank).toBe(3);
		expect(giants.goal).toBe(150);
		expect(giants.progress).toBe(90);
		const done = weaponProgress(direct, { giants: 150, kills: 5000 });
		expect(done.rank).toBe(5);
		expect(done.goal).toBe(0);
	});

	test("the Strange rank reads the main count", () => {
		expect(strangeRankName(0)).toBe("Strange");
		expect(strangeRankName(9)).toBe("Strange");
		expect(strangeRankName(10)).toBe("Unremarkable");
		expect(strangeRankName(8500)).toBe("Hale's Own");
		expect(
			weaponProgress(definition("rocket-launcher"), { kills: 120 }).strange
		).toBe(strangeRankName(120));
	});

	test("a Medi Gun's Strange rank counts charges, not healing", () => {
		const medi = weaponProgress(definition("medi-gun"), {
			charges: 12,
			healing: 90_000,
		});
		expect(medi.strangeCount).toBe(12);
		expect(medi.strange).toBe(strangeRankName(12));
	});

	test("snapshots skip unknown weapons and empty ones", () => {
		const snapshot = weaponMasterySnapshot({
			"direct-hit": { kills: 210 },
			"medi-gun": {},
			"not-a-weapon": { kills: 5 },
		});
		expect(Object.keys(snapshot)).toEqual(["direct-hit"]);
		expect(snapshot["direct-hit"]?.rank).toBe(1);
	});
});

describe("reports", () => {
	test("counts are cleaned and capped", () => {
		const clean = clampWeaponCounts({
			bogus: 5,
			giants: -3,
			healing: 1e12,
			kills: 12.7,
			worn: "9",
		});
		expect(clean).toEqual({ healing: WEAPON_REPORT_CAPS.healing, kills: 12 });
		expect(clampWeaponCounts(null)).toEqual({});
		expect(addWeaponCounts({ kills: 2 }, { giants: 1, kills: 3 })).toEqual({
			giants: 1,
			kills: 5,
		});
	});
});

describe("ranks held and strikes", () => {
	test("keys for each rank, Rank V titles, and no repeats", () => {
		const keys = weaponRanksHeld(
			weaponMasterySnapshot({ "direct-hit": { giants: 150, kills: 5000 } })
		);
		expect(keys).toEqual([1, 2, 3, 4, 5].map((r) => `weapon:direct-hit:${r}`));
		expect(weaponStrike("weapon:direct-hit:5")).toEqual({
			key: "weapon:direct-hit:5",
			name: "Direct Hit V: Mastered",
			title: "Direct Hit Master",
			xp: 1000,
		});
		expect(weaponStrike("weapon:direct-hit:2")?.title).toBe("");
		expect(weaponStrike("weapon:nope:1")).toBeNull();
		expect(weaponStrike("weapon:direct-hit:6")).toBeNull();
		expect(weaponTitles(keys)).toEqual(["Direct Hit Master"]);
	});

	test("a class's Quartermaster and the milestones", () => {
		const counts: Record<string, Record<string, number>> = {};
		for (const entry of weaponMasteryDefinitionsOf("spy")) {
			const c: Record<string, number> = {};
			for (const step of entry.steps) {
				c[step.counter] = Math.max(c[step.counter] ?? 0, step.goal);
			}
			counts[entry.weapon.id] = c;
		}
		const keys = weaponRanksHeld(weaponMasterySnapshot(counts));
		expect(keys).toContain("quartermaster:spy");
		expect(keys).toContain("arsenal:5");
		expect(keys).not.toContain("quartermaster:sniper");
		expect(weaponStrike("quartermaster:spy")).toEqual({
			key: "quartermaster:spy",
			name: "Spy Quartermaster",
			title: "Spy Quartermaster",
			xp: QUARTERMASTER_XP,
		});
		expect(weaponStrike("arsenal:25")?.title).toBe("Armorer");
		expect(WEAPON_MILESTONES.at(-1)?.count).toBe(WEAPONS.length);
	});

	test("a weapon with a damage penalty needs that much less Tank damage (#226)", () => {
		const tank = (id: string) =>
			WEAPON_MASTERY.find((entry) => entry.weapon.id === id)?.steps.find(
				(step) => step.counter === "tankDamage"
			);
		expect(tank("fan-owar")?.goal).toBe(12_500);
		expect(tank("fan-owar")?.task).toBe("Deal 12,500 damage to Tanks with it");
		expect(tank("wrap-assassin")?.goal).toBe(17_500);
		expect(tank("bat")?.goal).toBe(50_000);
		expect(tank("liberty-launcher")?.goal).toBe(187_500);
		// An afterburn penalty is not a penalty on what hits the Tank.
		expect(tank("degreaser")?.goal).toBe(250_000);
	});

	test("weapon lookup by id", () => {
		expect(weaponById("direct-hit")?.shortName).toBe("Direct Hit");
		expect(weaponById("connivers-kunai")?.shortName).toBe("Kunai");
	});
});

function weaponMasteryDefinitionsOf(cls: "spy") {
	return WEAPON_MASTERY.filter((entry) => entry.weapon.classes.includes(cls));
}
