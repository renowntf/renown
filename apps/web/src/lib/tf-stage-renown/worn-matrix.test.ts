// Worn items on every class, held by titan.tf's worn check (lib/tf-stage
// worn-matrix, worn-named, worn-cases, vendored from hype) on Renown's own
// catalogs, class models and stand poses:
// - the matrix: every worn item of every class (cosmetics, worn weapons,
//   each held weapon's second model such as a banner's backpack), in every
//   style, on the stage's own merc, within TF2's bonemerge and drawn
//   (worn-check.ts has the fault kinds and their limits);
// - the named items players reported, drawn on every class that can equip
//   them, as /loadout builds the merc;
// - a case built to have each fault, which must be caught.
//
// With TF_FULL_ASSET_SET naming the full served set's folder (on the asset
// PC E:\party-tf\assets) every pair is checked and a model the set lacks
// fails. Without it (the normal test run) the pairs whose GLBs are in the
// repo are checked, and the pairs whose GLBs are not are counted and
// printed: the full-set run is their gate. The named cases' GLBs must all
// be in the repo.

import { describe, expect, test } from "bun:test";

import { faultCases, rootlessCase } from "../tf-stage/worn-cases";
import { FAULT_KINDS, SHIELD_BONE } from "../tf-stage/worn-check";
import { faultCounts, runWornMatrix } from "../tf-stage/worn-matrix";
import { checkNamed } from "../tf-stage/worn-named";
import { NAMED_SHIELDS, NAMED_WORN } from "../tf-stage/worn-named-list";
import { NODE_KIT } from "./grip";
import { CLASS_IDS, GLB_TIMEOUT } from "./real-assets";
import { FULL_SET, renownSet, WORN_MODELS } from "./worn-set";

const set = renownSet(WORN_MODELS);
const full = FULL_SET !== null;

/** The whole matrix on the full set: about 100 s on the asset PC (76,184
 * pairs, 9,960 models, 8 Dec 2026); the repo's GLBs alone take seconds. */
const MATRIX_TIMEOUT = 30 * 60_000;

/** The pairs the repo's own GLBs give: 1,141 of 76,184 on 8 Dec 2026
 * (every pair whose models are in public/assets/renown/tf/models). Fewer
 * means models went missing from the repo. */
const REPO_PAIRS = 1100;

/** Named items by class whose models the repo lacks, for the report. */
const namedAbsent: string[] = [];

describe("worn items on every class (titan.tf's worn check, Renown's data)", () => {
	test(
		"every worn pair is served, placed as TF2 places it and drawn",
		async () => {
			const report = await runWornMatrix(NODE_KIT, set, { full });
			console.log(
				`worn matrix (${full ? "full set" : "repo GLBs"}): ${report.checked} of ${report.listed} pairs checked, ${report.absent.length} without their GLB, ${report.loaded} models, ${report.seconds.toFixed(0)} s; ${report.rootless.length} with bones on the model origin, ${report.unmerged.length} wholly on it`
			);
			if (full) {
				expect(report.checked).toBe(report.listed);
			} else {
				expect(report.checked + report.absent.length).toBe(report.listed);
				expect(report.checked).toBeGreaterThan(REPO_PAIRS);
			}
			expect(faultCounts(report.faults)).toEqual({});
			expect(report.faults).toEqual([]);
		},
		MATRIX_TIMEOUT
	);

	for (const [defindex, name] of NAMED_WORN) {
		test(
			`${name} (${defindex}) is drawn on every class that can equip it`,
			async () => {
				const classes = CLASS_IDS.filter(
					(cls) => set.catalog(cls).items[defindex]
				);
				expect(classes.length).toBeGreaterThan(0);
				for (const cls of classes) {
					expect(set.catalog(cls).items[defindex]?.n).toBe(name);
					// biome-ignore lint/performance/noAwaitInLoops: one merc at a time
					const named = await checkNamed(NODE_KIT, set, cls, defindex);
					expect(named.models.length).toBeGreaterThan(0);
					if (named.missing.length > 0) {
						expect(full).toBe(false);
						namedAbsent.push(`${cls} ${defindex} ${name}`);
						continue;
					}
					expect(named.drawn).toBeGreaterThan(0);
					expect({ cls, faults: named.faults }).toEqual({ cls, faults: [] });
					if (NAMED_SHIELDS.includes(defindex)) {
						expect(named.carriers).toContain(SHIELD_BONE);
					}
				}
			},
			GLB_TIMEOUT * 9
		);
	}

	// The named items' GLBs are in the repo, so every build draws them; one
	// missing would leave its case unchecked, as the Sub Zero Suit's was.
	test("every named case has its GLBs in the repo", () => {
		expect(namedAbsent).toEqual([]);
	});

	test(
		"a case built to have each fault is caught",
		async () => {
			const cases = await faultCases(NODE_KIT, set, {
				hat: { cls: "demoman", defindex: "920" }, // The Crone's Dome
				shield: { cls: "demoman", defindex: "131" }, // The Chargin' Targe
			});
			for (const kind of FAULT_KINDS) {
				expect({ caught: cases[kind].faults.map((f) => f.kind), kind }).toEqual(
					{ caught: expect.arrayContaining([kind]), kind }
				);
			}
			expect(cases["rootless-moved"].faults.map((f) => f.kind)).toContain(
				"engine-miss"
			);
			const rootless = await rootlessCase(NODE_KIT, set, {
				cls: "demoman",
				defindex: "920",
			});
			expect(rootless.faults).toEqual([]);
			expect(rootless.rootless.length).toBeGreaterThan(0);
		},
		GLB_TIMEOUT * 4
	);
});
