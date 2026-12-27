import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PLAYLISTS } from "@renown/game-data";

import { MODE_PLAN_ORDER, MODE_PLANS } from "./mode-plans";

// The picture of how each playlist plays (mode-plan.tsx, mode-plans.ts), on
// the update page, in the "?" card and in the manual.

const MANIFEST = readFileSync(
	join(import.meta.dir, "../../../../../tools/tf-assets/manifest.txt"),
	"utf8"
);
/** A drawing in mode-plan.tsx, with or without a mark on it. */
const DRAWING =
	/^(cards|drop:[1-3]|fort|hatch|loop|point:[A-E]|tags|umbrella)$/;

describe("mode pictures", () => {
	test("every playlist has one, under its own name, in board order", () => {
		expect(MODE_PLAN_ORDER).toEqual(PLAYLISTS.map((p) => p.id));
		expect(Object.keys(MODE_PLANS).sort()).toEqual([...MODE_PLAN_ORDER].sort());
		for (const playlist of PLAYLISTS) {
			expect(MODE_PLANS[playlist.id]?.label).toBe(playlist.label);
		}
	});

	test("a run is four or five beats, each with a name and a note", () => {
		for (const plan of Object.values(MODE_PLANS)) {
			expect(plan.beats.length).toBeGreaterThanOrEqual(4);
			expect(plan.beats.length).toBeLessThanOrEqual(5);
			expect(plan.badge.length).toBeGreaterThan(0);
			expect(plan.rule.length).toBeGreaterThan(0);
			const names = plan.beats.map((beat) => beat.name);
			expect(new Set(names).size).toBe(names.length);
			for (const beat of plan.beats) {
				expect(beat.name.length).toBeGreaterThan(0);
				expect(beat.note.length).toBeGreaterThan(0);
			}
		}
	});

	test("every picture is art the site already serves, or a drawing", () => {
		for (const plan of Object.values(MODE_PLANS)) {
			for (const beat of plan.beats) {
				if (beat.art.startsWith("/assets/")) {
					expect(MANIFEST).toContain(`  apps/web/public${beat.art}\n`);
				} else {
					expect(beat.art).toMatch(DRAWING);
				}
			}
		}
	});

	test("nothing in a picture is written with a dash for a pause", () => {
		for (const plan of Object.values(MODE_PLANS)) {
			const words = [
				plan.badge,
				plan.rule,
				...plan.beats.flatMap((beat) => [beat.name, beat.note]),
			].join(" ");
			expect(words).not.toContain("\u2014");
			expect(words).not.toContain("\u2013");
		}
	});
});
