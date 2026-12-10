// Every weapon each of the nine classes can hold is in his hands, not
// floating off them: built as /loadout builds the merc (titan.tf's stage,
// the vendored outfitFor and merc-build, on the real GLBs, catalogs and
// stand poses in public/), each weapon in the stand pose of its anim slot,
// in every style that changes its model. The nearer palm must be within
// N_HELD cm of the weapon (held-matrix.ts measures it).
//
// grip.test.ts holds both palms on the stock weapons of Scout and Demoman;
// this holds one palm on every weapon of every class.

import { describe, expect, test } from "bun:test";

import { buildMerc } from "../tf-stage/merc-build";
import {
	type HeldGap,
	heldLabel,
	heldPairs,
	heldServed,
	measureHeld,
	nearerPalm,
} from "./held-matrix";
import { CLASS_IDS, catalogOf, RENOWN_ASSETS } from "./real-assets";

const N_HELD = 12;

/** Building every weapon of a class on its model: generous. */
const CLASS_TIMEOUT = 5 * 60_000;

/** The worst gaps, for the log. */
function worst(gaps: readonly HeldGap[], count: number): string[] {
	return [...gaps]
		.sort((a, b) => nearerPalm(b) - nearerPalm(a))
		.slice(0, count)
		.map(
			(gap) =>
				`${heldLabel(gap.pair)}: right ${gap.right.toFixed(1)} cm, left ${gap.left.toFixed(1)} cm`
		);
}

describe("every held weapon of every class is in his hands (real GLBs)", () => {
	for (const cls of CLASS_IDS) {
		test(
			`${cls}: every weapon he holds is within ${N_HELD} cm of a palm`,
			async () => {
				const pairs = heldPairs(catalogOf(cls));
				expect(pairs.length).toBeGreaterThan(0);
				const absent = pairs.filter((pair) => !heldServed(RENOWN_ASSETS, pair));
				expect(absent.map(heldLabel)).toEqual([]);
				const gaps = await measureHeld(buildMerc, RENOWN_ASSETS, cls, pairs);
				console.log(
					`held matrix ${cls}: ${gaps.length} weapons; worst ${worst(gaps, 5).join("; ")}`
				);
				const floating = gaps
					.filter((gap) => nearerPalm(gap) > N_HELD)
					.map(
						(gap) => `${heldLabel(gap.pair)}: ${nearerPalm(gap).toFixed(1)} cm`
					);
				expect(floating).toEqual([]);
			},
			CLASS_TIMEOUT
		);
	}
});
