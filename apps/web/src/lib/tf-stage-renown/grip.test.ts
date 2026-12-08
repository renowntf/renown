// The 3D mercs hold their weapons as TF2 does: Scout and Demoman, each
// holding his stock primary, secondary and melee in the stand pose of its
// anim slot (the Demoman's Grenade Launcher in stand_SECONDARY, his
// Stickybomb Launcher in stand_PRIMARY), built from the real GLBs, catalogs
// and stand poses in public/ by titan.tf's stage (the vendored merc-build, as
// the site builds them), and every palm that holds the weapon is measured to
// the nearest point of it.
//
// N, the farthest a holding palm may be from the weapon, comes from the
// numbers of tools/tf-stage-grip.ts (8 Dec 2026, Renown's and titan.tf's
// equal row for row): in TF2's own poses the right palm is at most 6.1 cm
// from its weapon (the Stickybomb Launcher in stand_PRIMARY), so N_RIGHT is
// 7 cm; a left palm on a two-handed weapon is at most 4.8 cm (the same), so
// N_LEFT is 6 cm. The Grenade Launcher in stand_PRIMARY (its slot, not its
// anim slot) is 20.9 cm off with the left hand and a Pistol in the
// Scattergun's pose 14.0 cm: the floating guns this test is here to catch.

import { describe, expect, test } from "bun:test";

import { HELD_MARK } from "../tf-stage/dress";
import { buildMerc } from "../tf-stage/merc-build";
import { mercOutfit } from "./catalog";
import { gripOfMerc, holdWeapon } from "./grip";
import {
	catalogOf,
	GLB_TIMEOUT,
	HELD_SLOTS,
	RENOWN_ASSETS,
} from "./real-assets";

const N_RIGHT = 7;
const N_LEFT = 6;

/** TF2's stand poses that hold the weapon with both hands. */
const TWO_HANDED: Record<string, readonly string[]> = {
	demoman: ["primary", "secondary"],
	scout: ["primary", "secondary"],
};

describe("hands meet the stock weapons (titan.tf's stage, real GLBs)", () => {
	for (const cls of Object.keys(TWO_HANDED)) {
		const catalog = catalogOf(cls);
		for (const slot of HELD_SLOTS) {
			test(
				`${cls} holding his stock ${slot} in its anim slot's pose`,
				async () => {
					const outfit = mercOutfit(catalog, [], { hold: slot });
					expect(outfit.held).toBe(slot);
					const weapon = outfit.items.find((item) => item.held);
					expect(weapon).toBeDefined();
					const pose = outfit.pose as string;
					const merc = await holdWeapon(
						buildMerc,
						RENOWN_ASSETS,
						cls,
						weapon as NonNullable<typeof weapon>,
						pose
					);
					const grip = gripOfMerc(merc, HELD_MARK);
					expect(grip.right).toBeLessThanOrEqual(N_RIGHT);
					if (TWO_HANDED[cls]?.includes(pose)) {
						expect(grip.left).toBeLessThanOrEqual(N_LEFT);
					}
				},
				GLB_TIMEOUT
			);
		}
	}

	const wrongPoses = [
		["scout", "weapons/c_models/c_pistol/c_pistol", "the floating Pistol"],
		[
			"demoman",
			"weapons/c_models/c_grenadelauncher/c_grenadelauncher",
			"the Grenade Launcher by its slot, not its anim slot",
		],
	] as const;
	for (const [cls, model, what] of wrongPoses) {
		test(
			`a weapon in stand_PRIMARY that TF2 holds otherwise fails (${what})`,
			async () => {
				const merc = await holdWeapon(
					buildMerc,
					RENOWN_ASSETS,
					cls,
					{ held: true, model },
					"primary"
				);
				expect(gripOfMerc(merc, HELD_MARK).left).toBeGreaterThan(N_LEFT);
			},
			GLB_TIMEOUT
		);
	}
});
