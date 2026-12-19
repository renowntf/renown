import { describe, expect, test } from "bun:test";

import {
	WEAPON_COUNTERS,
	WEAPON_JOB_COUNTERS,
	WEAPON_REPORT_CAPS,
	WEAPON_REPORT_MAX_WEAPONS,
	WEAPONS,
	weaponForDefindex,
	weaponMasteryDefinition,
} from "../src/index";
import { defined, numbers, pluginSource, texts } from "./plugin-source";

// The plugin counts by its own copy of the counters, their caps and the list
// of items that help (SourcePawn cannot read this package). A copy that
// drifts would leave a step nobody can finish, so these tests read the
// plugin source and fail when the two disagree.

const weapons = pluginSource("weapons.inc");
const jobs = pluginSource("weapons_jobs.inc");

/** The counters each job of weapons_jobs.inc adds to. */
const JOB_COUNTERS: Readonly<Record<string, readonly string[]>> = {
	BANNER: ["allies"],
	BONK: ["uses", "blocked"],
	BUILD: ["uses"],
	CAMPER: ["healing"],
	CHARGE: ["uses", "boosted"],
	DARWIN: ["blocked"],
	FOOD: ["uses", "healing"],
	GAS: ["covered"],
	JAR: ["covered"],
	JET: ["uses", "boosted"],
	MINICRITS: ["uses", "boosted"],
	PARACHUTE: ["uses", "boosted"],
	RAZORBACK: ["saves"],
	REPAIR: ["repaired"],
	RINGER: ["saves", "blocked"],
	ROCKET_JUMP: ["uses", "boosted"],
	SAPPER: ["covered"],
	SENTRY: ["sentryKills"],
	STICKY_JUMP: ["uses", "boosted"],
	WATCH: ["uses", "boosted"],
	WRANGLER: ["sentryKills"],
};

/** Counters of a job, which only an item with that job gets. */
const JOB_ONLY = new Set<string>(
	WEAPON_COUNTERS.slice(WEAPON_COUNTERS.indexOf("allies"))
);

/** The switch of GetRenownWeaponJobs: definition index to job names. */
const jobsOf = new Map<number, string[]>();
for (const [, indexes, flags] of jobs.matchAll(
	/case ([\d, ]+):\s*return ([^;]+);/g
)) {
	const names = [...(flags ?? "").matchAll(/RENOWN_WJ_(\w+)/g)].map(
		(match) => match[1] ?? ""
	);
	for (const index of (indexes ?? "").split(",")) {
		jobsOf.set(Number(index.trim()), names);
	}
}

describe("the plugin's weapon mastery counts match the rules", () => {
	test("counters, in the same order, and their caps", () => {
		expect(texts(weapons, "g_WeaponMasteryCounterNames")).toEqual([
			...WEAPON_COUNTERS,
		]);
		expect(numbers(weapons, "g_WeaponMasteryCounterCaps")).toEqual(
			WEAPON_COUNTERS.map((counter) => WEAPON_REPORT_CAPS[counter])
		);
		expect(Number(defined(weapons, "RENOWN_WM_COUNTERS"))).toBe(
			WEAPON_COUNTERS.length
		);
		expect(WEAPON_COUNTERS.length).toBeGreaterThanOrEqual(WEAPON_JOB_COUNTERS);
		expect(Number(defined(weapons, "RENOWN_WM_REPORT_WEAPONS"))).toBe(
			WEAPON_REPORT_MAX_WEAPONS
		);
	});

	test("every copy of an item has the jobs its steps count", () => {
		expect(jobsOf.size).toBeGreaterThan(90);
		for (const weapon of WEAPONS) {
			const steps = weaponMasteryDefinition(weapon.id)?.steps ?? [];
			const needed = steps
				.map((step) => step.counter)
				.filter((counter) => JOB_ONLY.has(counter));
			for (const defindex of [weapon.defindex, ...weapon.variants]) {
				const counted = (jobsOf.get(defindex) ?? []).flatMap(
					(job) => JOB_COUNTERS[job] ?? []
				);
				for (const counter of needed) {
					expect({ counted, defindex, id: weapon.id }).toEqual({
						counted: expect.arrayContaining([counter]),
						defindex,
						id: weapon.id,
					});
				}
			}
		}
	});

	test("every item in the plugin's list has steps on its job", () => {
		for (const [defindex, names] of jobsOf) {
			const weapon = weaponForDefindex(defindex);
			const steps = weaponMasteryDefinition(weapon?.id ?? "")?.steps ?? [];
			const used = new Set<string>(steps.map((step) => step.counter));
			for (const name of names) {
				const counters = JOB_COUNTERS[name] ?? [];
				expect({
					defindex,
					name,
					used: counters.some((counter) => used.has(counter)),
				}).toEqual({ defindex, name, used: true });
			}
		}
	});
});
