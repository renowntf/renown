// The BLU look of everything robots wear: robots are always BLU, and the
// item GLBs are converted in their RED look. titan.tf's skins.py writes, per
// RED material, what BLU changes (another texture, another tint) into
// <assets>/skins/blu.json with the BLU textures beside it. This copies the
// part robots need into Renown, keyed by the material name each item GLB
// actually carries, so the robot preview can put BLU on:
//
//   apps/web/public/assets/renown/tf/skins/blu.json    {version, materials}
//   apps/web/public/assets/renown/tf/skins/<texture>.webp
//
//   bun tools/robot-skins.ts [--assets <titan.tf asset folder>] [--tf <TF2 tf folder>] [--check]
//
// Some GLBs name a material by its file name only ("sparring") where the
// index names it by its path under materials/ ("models/player/items/heavy/
// sparring"): the item's own model (its $cdmaterials folders, read from
// tf2_misc_dir.vpk) says which folder it is in. --check writes nothing and
// exits 1 when the committed files differ from what the sources give.

import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import {
	MVM_ROBOTS,
	robotWearModels,
} from "../packages/game-data/src/mvm-robots";
import { DEFAULT_TF_DIR } from "./robot-roster/source";
import { openVpk, type Vpk } from "./tf-vpk";

const LEADING_SLASHES = /^\/+/;

interface Look {
	map?: string;
	tint?: string;
}

const args = process.argv.slice(2);
const flag = (name: string) => {
	const at = args.indexOf(name);
	return at >= 0 ? args[at + 1] : undefined;
};
const assets =
	flag("--assets") ?? process.env.TF_ASSETS ?? "E:\\party-tf\\assets";
const tfDir = flag("--tf") ?? process.env.TF2_TF_DIR ?? DEFAULT_TF_DIR;
const check = args.includes("--check");
const out = join(
	import.meta.dir,
	"..",
	"apps",
	"web",
	"public",
	"assets",
	"renown",
	"tf",
	"skins"
);

/** The material names a GLB's meshes use. */
function glbMaterials(path: string): string[] {
	const data = readFileSync(path);
	const length = data.readUInt32LE(12);
	const gltf = JSON.parse(data.subarray(20, 20 + length).toString("utf8")) as {
		materials?: { name?: string }[];
	};
	return (gltf.materials ?? []).flatMap((m) => (m.name ? [m.name] : []));
}

/** An MDL's $cdmaterials folders (studiohdr_t cdtextures), lower case. */
function cdMaterials(vpk: Vpk, model: string): string[] {
	const data = vpk.read(`models/${model}.mdl`);
	if (!data) {
		throw new Error(`tf2_misc_dir.vpk has no models/${model}.mdl`);
	}
	const count = data.readInt32LE(212);
	const table = data.readInt32LE(216);
	const folders: string[] = [];
	for (let i = 0; i < count; i += 1) {
		const at = data.readInt32LE(table + i * 4);
		const end = data.indexOf(0, at);
		// Written with backslashes, some with a leading one.
		folders.push(
			data
				.toString("latin1", at, end)
				.replaceAll("\\", "/")
				.replace(LEADING_SLASHES, "")
				.toLowerCase()
		);
	}
	return folders;
}

const index = JSON.parse(
	readFileSync(join(assets, "skins", "blu.json"), "utf8")
) as { materials: Record<string, Look>; version: number };
const pack = openVpk(join(tfDir, "tf2_misc_dir.vpk"));

const drawn = new Set(
	MVM_ROBOTS.flatMap((robot) =>
		[robot.loadout, ...(robot.loadoutVariants ?? []).map((v) => v.loadout)]
			.filter((loadout) => loadout !== null)
			.flatMap((loadout) => robotWearModels(loadout))
	)
);

const materials: Record<string, Look> = {};
for (const model of [...drawn].sort()) {
	const glb = join(assets, "models", `${model}.glb`);
	if (!existsSync(glb)) {
		console.log(`not converted: ${model}`);
		continue;
	}
	for (const name of glbMaterials(glb)) {
		const key = name.toLowerCase();
		const path = key.includes("/")
			? key
			: cdMaterials(pack, model)
					.map((folder) => `${folder}${key}`)
					.find((candidate) => index.materials[candidate]);
		const look = path ? index.materials[path] : undefined;
		if (!look) {
			continue;
		}
		const before = materials[key];
		if (before && JSON.stringify(before) !== JSON.stringify(look)) {
			throw new Error(`${key}: two BLU looks (${model})`);
		}
		materials[key] = look;
	}
}

const sorted = Object.fromEntries(
	Object.entries(materials).sort(([a], [b]) => a.localeCompare(b))
);
const text = `${JSON.stringify({ materials: sorted, version: index.version }, null, "\t")}\n`;
const textures = [
	...new Set(
		Object.values(sorted).flatMap((look) => (look.map ? [look.map] : []))
	),
].sort();

if (check) {
	const indexPath = join(out, "blu.json");
	const same =
		existsSync(indexPath) &&
		readFileSync(indexPath, "utf8") === text &&
		textures.every((texture) => {
			const own = join(out, `${texture}.webp`);
			const source = join(assets, "skins", `${texture}.webp`);
			return existsSync(own) && readFileSync(own).equals(readFileSync(source));
		});
	console.log(same ? "robot skins up to date" : "robot skins differ");
	process.exit(same ? 0 : 1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "blu.json"), text);
for (const texture of textures) {
	const target = join(out, `${texture}.webp`);
	mkdirSync(dirname(target), { recursive: true });
	copyFileSync(join(assets, "skins", `${texture}.webp`), target);
}
console.log(
	`${Object.keys(sorted).length} BLU materials, ${textures.length} textures`
);
