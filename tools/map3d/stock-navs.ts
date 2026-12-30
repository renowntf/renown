// Copies the nav meshes TF2 itself has for some maps to a folder, for the
// pictures drawn of those maps (.github/workflows/map-pictures.yml):
//
//   bun tools/map3d/stock-navs.ts <tf folder> <out folder> cp_dustbowl ...
//
// Most of them are inside tf2_misc.vpk, the rest are files in tf/maps. A map
// without one is named and left out.

import {
	copyFileSync,
	existsSync,
	mkdirSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { openVpk } from "../tf-vpk";

const [tf = "", out = "", ...maps] = process.argv.slice(2);
if (!(tf && out && maps.length > 0)) {
	throw new Error("stock-navs: give the tf folder, the out folder and maps");
}
mkdirSync(out, { recursive: true });
const pack = openVpk(join(tf, "tf2_misc_dir.vpk"));
for (const map of maps) {
	const target = join(out, `${map}.nav`);
	const packed = pack.read(`maps/${map}.nav`);
	const loose = join(tf, "maps", `${map}.nav`);
	if (packed) {
		writeFileSync(target, packed);
	} else if (existsSync(loose)) {
		copyFileSync(loose, target);
	} else {
		console.log(`${map}: TF2 has no nav mesh for it`);
	}
}
