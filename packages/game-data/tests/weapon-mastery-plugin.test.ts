import { describe, expect, test } from "bun:test";

import {
	WEAPON_COUNTERS,
	WEAPON_JOB_COUNTERS,
	WEAPON_REPORT_CAPS,
	WEAPON_REPORT_MAX_WEAPONS,
} from "../src/weapon-counters";
import { ITEM_STEPS } from "../src/weapon-items";
import {
	masteredDefindexes,
	sharedMeleeDefindexes,
	stockMeleeOfClass,
	weaponForDefindex,
} from "../src/weapon-mastery";
import { defined, numbers, pluginSource, texts } from "./plugin-source";

// The plugin keeps its own copy of the counters, caps and roster indexes,
// because SourcePawn cannot read this package. A counter whose name differs
// is dropped by the API, so these tests read the plugin source and fail when
// the two disagree.

const weapons = pluginSource("weapons.inc");
const table = pluginSource("weapons_table.inc");
const jobs = [
	"weapons_jobs.inc",
	"weapons_jobs_events.inc",
	"weapons_jobs_health.inc",
]
	.map(pluginSource)
	.join("\n");

function itemDefine(id: string): string {
	return `RENOWN_WMI_${id.toUpperCase().replaceAll("-", "_")}`;
}

describe("the plugin's weapon mastery matches the rules", () => {
	test("the counters, in order", () => {
		expect(texts(weapons, "g_WeaponMasteryCounterNames")).toEqual([
			...WEAPON_COUNTERS,
		]);
		expect(Number(defined(weapons, "RENOWN_WM_COUNTERS"))).toBe(
			WEAPON_COUNTERS.length
		);
	});

	test("each counter's number is its place", () => {
		for (const [place, counter] of WEAPON_COUNTERS.entries()) {
			const name = counter.replace(/[A-Z]/g, (letter) => `_${letter}`);
			expect(defined(weapons, `RENOWN_WM_${name.toUpperCase()}`)).toBe(
				String(place)
			);
		}
	});

	test("it counts enough to start the item jobs", () => {
		expect(
			Number(defined(weapons, "RENOWN_WM_COUNTERS"))
		).toBeGreaterThanOrEqual(WEAPON_JOB_COUNTERS);
	});

	test("the caps of one report", () => {
		expect(numbers(weapons, "g_WeaponMasteryCounterCaps")).toEqual(
			WEAPON_COUNTERS.map((counter) => WEAPON_REPORT_CAPS[counter])
		);
		expect(Number(defined(weapons, "RENOWN_WM_REPORT_WEAPONS"))).toBe(
			WEAPON_REPORT_MAX_WEAPONS
		);
	});

	test("the roster's indexes and the item each one is", () => {
		const defindexes = [...masteredDefindexes()].sort((a, b) => a - b);
		expect(numbers(table, "g_RenownWeaponDefindexes")).toEqual(defindexes);
		const items = new Map(
			[...ITEM_STEPS.keys()].map((id) => [
				id,
				Number(defined(table, itemDefine(id))),
			])
		);
		expect(numbers(table, "g_RenownWeaponItems")).toEqual(
			defindexes.map(
				(defindex) => items.get(weaponForDefindex(defindex)?.id ?? "") ?? 0
			)
		);
	});

	test("the melee weapons several classes hold, and what each counts as", () => {
		expect(numbers(table, "g_RenownSharedMelee")).toEqual(
			sharedMeleeDefindexes()
		);
		// The order of TFClassType, from 1.
		expect(numbers(table, "g_RenownStockMelee").slice(1)).toEqual(
			(
				[
					"scout",
					"sniper",
					"soldier",
					"demoman",
					"medic",
					"heavy",
					"pyro",
					"spy",
					"engineer",
				] as const
			).map((classId) => stockMeleeOfClass(classId).defindex)
		);
	});

	test("every item with its own job is counted", () => {
		// The Short Circuit's steps are plain kills.
		const missing = [...ITEM_STEPS.keys()].filter(
			(id) =>
				id !== "short-circuit" &&
				!new RegExp(`\\b${itemDefine(id)}\\b`).test(jobs)
		);
		expect(missing).toEqual([]);
	});
});
