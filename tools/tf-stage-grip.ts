// Prints how far each palm is from the weapon a merc holds, for Scout and
// Demoman holding each stock weapon in every stand pose their class has:
// Renown's build (the vendored titan.tf stage and Renown's GLBs, catalogs
// and poses) and, given a hype checkout and its asset folder, titan.tf's
// own. The pose TF2 holds the weapon in (its anim slot in the catalog) is
// marked. The hand grip test (apps/web/src/lib/tf-stage-renown/grip.test.ts)
// takes its limits from these numbers.
//
//   bun tools/tf-stage-grip.ts [<hype checkout> <hype asset folder>]
//
// Distances in cm, from the palm (the hand bone
// and its four finger roots) to the nearest point of the weapon.

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { HELD_MARK } from "../apps/web/src/lib/tf-stage/dress";
import { buildMerc } from "../apps/web/src/lib/tf-stage/merc-build";
import {
	type ClassCatalog,
	mercOutfit,
} from "../apps/web/src/lib/tf-stage-renown/catalog";
import {
	type GripAssets,
	gripOfMerc,
	holdWeapon,
} from "../apps/web/src/lib/tf-stage-renown/grip";
import {
	HELD_SLOTS,
	RENOWN_ASSETS,
	RENOWN_PUBLIC,
} from "../apps/web/src/lib/tf-stage-renown/real-assets";

type Build = typeof buildMerc;

const CLASSES = ["demoman", "scout"];

function readJson<T>(path: string): T {
	return JSON.parse(readFileSync(path, "utf8")) as T;
}

async function table(
	name: string,
	build: Build,
	assets: GripAssets,
	catalogs: string
) {
	console.log(`\n${name}`);
	console.log("class    weapon slot  pose            right   left");
	for (const cls of CLASSES) {
		const catalog = readJson<ClassCatalog>(join(catalogs, `items-${cls}.json`));
		const poses = Object.keys(
			readJson<object>(join(assets.stances, `${cls}.json`))
		).sort();
		for (const slot of HELD_SLOTS) {
			const outfit = mercOutfit(catalog, [], { hold: slot });
			const weapon = outfit.items.find((item) => item.held);
			if (!weapon) {
				continue;
			}
			for (const pose of poses) {
				// biome-ignore lint/performance/noAwaitInLoops: one merc at a time keeps the memory flat and the rows in order
				const merc = await holdWeapon(build, assets, cls, weapon, pose);
				const grip = gripOfMerc(merc, HELD_MARK);
				const mark = pose === outfit.pose ? "  <- TF2's pose (anim slot)" : "";
				console.log(
					`${cls.padEnd(8)} ${slot.padEnd(12)} ${pose.padEnd(15)} ${grip.right.toFixed(1).padStart(5)} ${grip.left.toFixed(1).padStart(6)}${mark}`
				);
			}
		}
	}
}

await table(
	"Renown: vendored tf-stage, Renown assets",
	buildMerc,
	RENOWN_ASSETS,
	join(RENOWN_PUBLIC, "tf")
);

const [hypeCheckout, hypeAssets] = process.argv.slice(2);
if (hypeCheckout && hypeAssets) {
	const hype = await import(
		join(resolve(hypeCheckout), "packages/tf-stage/src/merc-build.ts")
	);
	const assets = resolve(hypeAssets);
	await table(
		"titan.tf: hype tf-stage, hype assets",
		hype.buildMerc as Build,
		{
			classes: join(assets, "classes"),
			models: join(assets, "models"),
			stances: join(assets, "stances"),
		},
		assets
	);
}
