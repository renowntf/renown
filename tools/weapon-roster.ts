// Builds the weapon roster for weapon mastery from TF2's own item schema:
// every stock and unlock weapon a merc can equip, once each. Reskins and
// special editions (Festive, Botkiller, Upgradeable, war paints, promo and
// gold copies such as the Lugermorph or the Golden Wrench) fold into the
// weapon they copy, as its `variants`, so a Festive Rocket Launcher counts
// for the Rocket Launcher. The output is
// packages/game-data/src/tf2-weapons.generated.ts with the item texts beside it
// (tf2-weapon-texts.generated.ts), plus a list of backpack icons for
// tools/weapon-icons.py to export (tools/weapon-icons.json).
//
//   bun tools/weapon-roster.ts [<tf folder>] [--dump]
//
// <tf folder> is the game's tf folder (default: the Steam library path
// below). It reads two files that a TF2 install keeps loose on disk:
// scripts/items/items_game.txt (the item schema) and resource/tf_english.txt
// (the English names and attribute lines). Then, for the icons:
//
//   python -I tools/weapon-icons.py <tf folder> tools/weapon-icons.json apps/web/public/assets/renown/weapons
//
// (needs the pip packages vpk, srctools and pillow). --dump prints every
// weapon with its variants instead of writing files, to check the folding.
//
// The steps live in tools/weapon-roster/: items.ts reads the weapons,
// fold.ts folds the copies, weapons.ts makes the rows, output.ts writes.

import { join } from "node:path";

import { readTfSchema } from "./tf-schema/schema";
import { foldWeapons } from "./weapon-roster/fold";
import { readWeaponItems } from "./weapon-roster/items";
import { dumpRoster, writeRoster } from "./weapon-roster/output";
import { readStrangeRanks } from "./weapon-roster/strange-ranks";
import { buildWeapons } from "./weapon-roster/weapons";

const DEFAULT_TF = "E:\\SteamLibrary\\steamapps\\common\\Team Fortress 2\\tf";
const args = process.argv.slice(2);
const DUMP = args.includes("--dump");
const TF = args.find((arg) => !arg.startsWith("--")) ?? DEFAULT_TF;
const ROOT = join(import.meta.dir, "..");

const schema = readTfSchema(TF);
const { groups, reskins } = foldWeapons(readWeaponItems(schema));
const weapons = buildWeapons(schema, groups);

if (DUMP) {
	dumpRoster(weapons, reskins);
} else {
	writeRoster(ROOT, weapons, readStrangeRanks(schema), reskins);
}
