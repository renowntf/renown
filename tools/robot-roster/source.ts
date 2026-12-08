// The TF2 files the robot roster is built from, out of a TF2 install's tf/
// folder: the stock population files packed in tf2_misc_dir.vpk
// (scripts/population/), and the item schema (scripts/items/items_game.txt
// with resource/tf_english.txt) the merc loadout's item catalog is built
// from. robot-roster.ts and the roster's staleness check both read them here.

import { existsSync } from "node:fs";
import { join } from "node:path";

import type { PopReader } from "../popfile-kv";
import type { LoadoutSource } from "../robot-loadout";
import { buildCatalogs } from "../tf-items/catalog";
import { readTfSchema } from "../tf-schema/schema";
import { openVpk } from "../tf-vpk";

/** Where a TF2 client keeps tf/ on the machines that build the roster. */
export const DEFAULT_TF_DIR =
	"E:\\SteamLibrary\\steamapps\\common\\Team Fortress 2\\tf";

const MISC_PACK = "tf2_misc_dir.vpk";
const ITEMS_GAME = join("scripts", "items", "items_game.txt");

/** The tf/ folder to build from: TF2_TF_DIR, else the default, when it has
 * the files; null when this machine has no TF2. */
export function findTfDir(): string | null {
	const dir = process.env.TF2_TF_DIR ?? DEFAULT_TF_DIR;
	return existsSync(join(dir, MISC_PACK)) && existsSync(join(dir, ITEMS_GAME))
		? dir
		: null;
}

export interface RosterSource {
	loadouts: LoadoutSource;
	read: PopReader;
}

export function readRosterSource(tfDir: string): RosterSource {
	const pack = openVpk(join(tfDir, MISC_PACK));
	const read: PopReader = (file) => {
		const bytes = pack.read(`scripts/population/${file}`);
		if (!bytes) {
			throw new Error(`${MISC_PACK} has no scripts/population/${file}`);
		}
		return bytes.toString("utf8");
	};
	const schema = readTfSchema(tfDir);
	return { loadouts: { catalogs: buildCatalogs(schema), schema }, read };
}
