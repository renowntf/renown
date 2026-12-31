// The icons command: gives the population files that are already in the TF2
// files store (tools/tf-assets) the wave bar pictures the import gives today
// (workshop-icons.ts). It asks neither Steam nor the authors, so nothing but
// the pictures can change: an import could also bring in a file its author
// replaced since.
//
// The new files join the store under their own hash and the old ones stay,
// so a checkout of an older commit still finds its files.

import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	WORKSHOP_CATALOG_FILES,
	WORKSHOP_CATALOG_MAPS,
} from "../../packages/game-data/src/workshop-catalog";
import { workshopMissionFile } from "../../packages/game-data/src/workshop-files";
import {
	type GiantIconSplit,
	withTf2ClassIcons,
} from "../../packages/game-data/src/workshop-icons";
import { summarizePopfile } from "../../packages/game-data/src/workshop-popfile";
import {
	type ImportedWorkshopMission,
	importedWorkshopMissions,
} from "../../packages/game-data/src/workshop-sources";
import { writeCatalog } from "./catalog";
import { fail, type Options, ROOT } from "./config";
import { sha256 } from "./steam";

const MANIFEST_FILE = join(ROOT, "tools", "tf-assets", "manifest.txt");
const MANIFEST_POPFILE =
	/^([0-9a-f]{64}) {2}game\/tf\/scripts\/population\/(.+)\.pop$/;

export interface IconUpdate {
	bytes: Buffer;
	/** The hash of the file as it is now. */
	from: string;
	giants: GiantIconSplit[];
	/** The population file, without ".pop". */
	name: string;
	/** The hash of the file with the new pictures. */
	to: string;
}

/** The population files of the manifest: their hash by name, without ".pop". */
export function manifestPopfiles(manifest: string): Map<string, string> {
	const files = new Map<string, string>();
	for (const line of manifest.split("\n")) {
		const [, hash, name] = MANIFEST_POPFILE.exec(line) ?? [];
		if (hash && name) {
			files.set(name, hash);
		}
	}
	return files;
}

/** The texts of the files a file builds on, nearest first. TF2's own are not here. */
export function baseTexts(
	name: string,
	files: ReadonlyMap<string, Buffer>
): string[] {
	const found = new Map<string, string>();
	const queue = [name];
	for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
		const text = files.get(at)?.toString("latin1");
		if (text === undefined || found.has(at)) {
			continue;
		}
		found.set(at, text);
		queue.push(...(summarizePopfile(text)?.bases ?? []));
	}
	found.delete(name);
	return [...found.values()];
}

/**
 * What today's pictures change in a file, or null when it has them already.
 * `bases` are the texts of the files it builds on (baseTexts).
 */
export function iconUpdate(
	name: string,
	bytes: Buffer,
	bases: readonly string[] = []
): IconUpdate | null {
	const { giants, text } = withTf2ClassIcons(bytes.toString("latin1"), bases);
	const changed = Buffer.from(text, "latin1");
	return changed.equals(bytes)
		? null
		: {
				bytes: changed,
				from: sha256(bytes),
				giants,
				name,
				to: sha256(changed),
			};
}

/** The manifest with the new hash of every updated file; no line moves. */
export function manifestWith(
	manifest: string,
	updates: readonly IconUpdate[]
): string {
	const byName = new Map(updates.map((update) => [update.name, update]));
	return manifest
		.split("\n")
		.map((line) => {
			const [, hash, name] = MANIFEST_POPFILE.exec(line) ?? [];
			const update = name ? byName.get(name) : undefined;
			return update && hash === update.from
				? `${update.to}${line.slice(update.from.length)}`
				: line;
		})
		.join("\n");
}

/** The catalog's missions with the size and hash of every updated file. */
export function missionsWith(
	missions: readonly ImportedWorkshopMission[],
	updates: readonly IconUpdate[]
): ImportedWorkshopMission[] {
	const byName = new Map(updates.map((update) => [update.name, update]));
	return missions.map((mission) => {
		const update = byName.get(workshopMissionFile(mission));
		return update
			? { ...mission, bytes: update.bytes.length, sha256: update.to }
			: mission;
	});
}

export async function runIcons(options: Options): Promise<void> {
	const store = options.store ?? fail("icons needs --store <TF2 files store>");
	const manifest = await readFile(MANIFEST_FILE, "utf8");
	const hashes = manifestPopfiles(manifest);
	const files = new Map<string, Buffer>();
	const problems: string[] = [];
	for (const name of WORKSHOP_CATALOG_FILES) {
		const hash = hashes.get(name);
		if (!hash) {
			problems.push(`${name}.pop is not in the manifest`);
			continue;
		}
		const path = join(store, "objects", hash);
		if (!existsSync(path)) {
			problems.push(`the store has no ${hash} for ${name}.pop`);
			continue;
		}
		const bytes = await readFile(path);
		if (sha256(bytes) !== hash) {
			problems.push(`the store's ${hash} for ${name}.pop is damaged`);
			continue;
		}
		files.set(name, bytes);
	}
	// Half an update would leave the manifest and the store apart.
	if (problems.length > 0) {
		fail(`${problems.join("\n")}\nNothing written.`);
	}
	const updates = [...files]
		.map(([name, bytes]) => iconUpdate(name, bytes, baseTexts(name, files)))
		.filter((update) => update !== null);
	for (const update of updates) {
		const pictures = update.giants
			.filter((split) => split.to)
			.map((split) => `wave ${split.wave} ${split.from} > ${split.to}`);
		console.log(`${update.name}: ${pictures.join(", ") || "pictures"}`);
	}
	console.log(
		`\n${updates.length} of ${WORKSHOP_CATALOG_FILES.length} files change`
	);
	if (options.dryRun) {
		console.log("Dry run: nothing written.");
		return;
	}
	if (updates.length === 0) {
		return;
	}
	// The store first: a manifest line must never name a file it lacks.
	for (const update of updates) {
		const path = join(store, "objects", update.to);
		if (!existsSync(path)) {
			await writeFile(`${path}.tmp`, update.bytes);
			await rename(`${path}.tmp`, path);
		}
	}
	await writeCatalog(
		WORKSHOP_CATALOG_MAPS,
		missionsWith(importedWorkshopMissions(), updates),
		WORKSHOP_CATALOG_FILES
	);
	await writeFile(MANIFEST_FILE, manifestWith(manifest, updates));
	console.log(
		"Wrote the store, the manifest and the catalog. Run sync.sh for every machine with a store before the commit ships."
	);
}
