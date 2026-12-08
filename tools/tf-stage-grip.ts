// Prints how far each palm is from the weapon a merc holds, for Scout and
// Demoman holding each stock weapon in every stand pose their class has:
// Renown's build (the vendored titan.tf stage and Renown's GLBs and poses)
// and, given a hype checkout and its asset folder, titan.tf's own. The hand
// grip test (apps/web/src/lib/tf-stage-renown/grip.test.ts) takes its limits
// from these numbers.
//
//   bun tools/tf-stage-grip.ts [<hype checkout> <hype asset folder>]
//
// Run it from the repo root. Distances in cm, from the palm (the hand bone
// and its four finger roots) to the nearest point of the weapon.

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { HELD_MARK } from "../apps/web/src/lib/tf-stage/dress";
import { buildMerc } from "../apps/web/src/lib/tf-stage/merc-build";
import {
	type GripAssets,
	gripOf,
	holdWeapon,
} from "../apps/web/src/lib/tf-stage-renown/grip";

type Build = typeof buildMerc;

const STOCK: Record<string, Record<string, string>> = {
	demoman: {
		melee: "weapons/c_models/c_bottle/c_bottle",
		primary: "weapons/c_models/c_grenadelauncher/c_grenadelauncher",
		secondary: "weapons/c_models/c_stickybomb_launcher/c_stickybomb_launcher",
	},
	scout: {
		melee: "weapons/c_models/c_bat",
		primary: "weapons/c_models/c_scattergun",
		secondary: "weapons/c_models/c_pistol/c_pistol",
	},
};

const renownPublic = resolve("apps/web/public/assets/renown");
const renown: GripAssets = {
	classes: join(renownPublic, "models"),
	models: join(renownPublic, "tf/models"),
	stances: join(renownPublic, "stances"),
};

async function table(name: string, build: Build, assets: GripAssets) {
	console.log(`\n${name}`);
	console.log("class    weapon slot  pose       right   left");
	for (const [cls, weapons] of Object.entries(STOCK)) {
		const poses = Object.keys(
			JSON.parse(readFileSync(join(assets.stances, `${cls}.json`), "utf8"))
		).sort();
		for (const [slot, model] of Object.entries(weapons)) {
			for (const pose of poses) {
				// biome-ignore lint/performance/noAwaitInLoops: one merc at a time keeps the memory flat and the rows in order
				const merc = await holdWeapon(
					build,
					assets,
					cls,
					{ held: true, model },
					pose
				);
				const grip = gripOf(merc, HELD_MARK);
				const mark = pose === slot ? "  <- its own slot" : "";
				console.log(
					`${cls.padEnd(8)} ${slot.padEnd(12)} ${pose.padEnd(10)} ${grip.right.toFixed(1).padStart(5)} ${grip.left.toFixed(1).padStart(6)}${mark}`
				);
			}
		}
	}
}

await table("Renown: vendored tf-stage, Renown assets", buildMerc, renown);

const [hypeCheckout, hypeAssets] = process.argv.slice(2);
if (hypeCheckout && hypeAssets) {
	const hype = await import(
		join(resolve(hypeCheckout), "packages/tf-stage/src/merc-build.ts")
	);
	await table("titan.tf: hype tf-stage, hype assets", hype.buildMerc as Build, {
		classes: join(resolve(hypeAssets), "classes"),
		models: join(resolve(hypeAssets), "models"),
		stances: join(resolve(hypeAssets), "stances"),
	});
}
