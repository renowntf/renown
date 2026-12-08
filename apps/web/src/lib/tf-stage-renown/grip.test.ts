// The 3D mercs hold their weapons as titan.tf's do: Scout and Demoman, each
// holding his stock primary, secondary and melee, built from the real GLBs
// and stand poses in public/ by titan.tf's stage (the vendored merc-build,
// as the site builds them), and every palm that holds the weapon in TF2's
// pose is measured to the nearest point of it.
//
// N, the farthest a holding palm may be from the weapon, comes from
// titan.tf's own numbers (tools/tf-stage-grip.ts on hype's stage and assets,
// 8 Dec 2026): the right palm is at most 5.8 cm from its weapon (Demoman's
// Grenade Launcher in TF2's stand_PRIMARY), so N_RIGHT is 6 cm; a left palm
// on a two-handed weapon is at most 8.3 cm (the same launcher's fore-end),
// so N_LEFT is 9 cm. A Pistol in the Scattergun's pose is 14 cm off with the
// left hand, which is the floating gun this test is here to catch.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { HELD_MARK } from "../tf-stage/dress";
import { buildMerc } from "../tf-stage/merc-build";
import type { ClassCatalog } from "./catalog";
import { mercOutfit } from "./catalog";
import { type GripAssets, gripOf, holdWeapon } from "./grip";

const N_RIGHT = 6;
const N_LEFT = 9;
/** Loading and posing the real GLBs: generous, for a busy test machine. */
const GLB_TIMEOUT = 30_000;

const PUBLIC = resolve(import.meta.dir, "../../../public/assets/renown");
const ASSETS: GripAssets = {
	classes: join(PUBLIC, "models"),
	models: join(PUBLIC, "tf/models"),
	stances: join(PUBLIC, "stances"),
};

/** TF2's stand poses that hold the weapon with both hands. */
const TWO_HANDED: Record<string, readonly string[]> = {
	demoman: ["primary", "secondary"],
	scout: ["primary", "secondary"],
};

const SLOTS = ["primary", "secondary", "melee"] as const;

function catalogOf(cls: string): ClassCatalog {
	return JSON.parse(
		readFileSync(join(PUBLIC, `tf/items-${cls}.json`), "utf8")
	) as ClassCatalog;
}

describe("hands meet the stock weapons (titan.tf's stage, real GLBs)", () => {
	for (const cls of Object.keys(TWO_HANDED)) {
		const catalog = catalogOf(cls);
		for (const slot of SLOTS) {
			test(
				`${cls} holding his stock ${slot}`,
				async () => {
					const outfit = mercOutfit(catalog, [], { hold: slot });
					expect(outfit.held).toBe(slot);
					const weapon = outfit.items.find((item) => item.held);
					expect(weapon).toBeDefined();
					const merc = await holdWeapon(
						buildMerc,
						ASSETS,
						cls,
						weapon as NonNullable<typeof weapon>,
						slot
					);
					const grip = gripOf(merc, HELD_MARK);
					expect(grip.right).toBeLessThanOrEqual(N_RIGHT);
					if (TWO_HANDED[cls]?.includes(slot)) {
						expect(grip.left).toBeLessThanOrEqual(N_LEFT);
					}
				},
				GLB_TIMEOUT
			);
		}
	}

	test(
		"a weapon in another slot's pose fails the check (the floating Pistol)",
		async () => {
			const merc = await holdWeapon(
				buildMerc,
				ASSETS,
				"scout",
				{ held: true, model: "weapons/c_models/c_pistol/c_pistol" },
				"primary"
			);
			expect(gripOf(merc, HELD_MARK).left).toBeGreaterThan(N_LEFT);
		},
		GLB_TIMEOUT
	);
});
