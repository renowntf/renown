// The SourcePawn NavMesh plugin (KitRifty/sourcepawn-navmesh) the release
// ships as navmesh.smx, for the self-test runs of tools/plugin-test.ts: the
// live servers load it, and Renown's random nav spots (bosses, the Extraction
// Teleporter) take its hiding spots, so the self-test runs it too. The same pinned commit, cache folder
// and three SourcePawn 1.12 fixes as tools/compile-sourcemod.ps1 and
// tools/plugin-linux.sh.
//
//   bun tools/navmesh-source.ts    prints the scripting folder (navmesh.sp, include/navmesh.inc)

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const NAVMESH_COMMIT = "2179f82ea57410a8840cef6f85b1f66e78f54657";
const NAVMESH_URL = `https://raw.githubusercontent.com/KitRifty/sourcepawn-navmesh/${NAVMESH_COMMIT}/addons/sourcemod/scripting`;
const cacheRoot = resolve(
	import.meta.dir,
	"../.vendor-cache/sourcepawn-navmesh"
);

/** The fixes compile-sourcemod.ps1 makes to navmesh.sp, [from, to]. */
const FIXES: readonly [string, string][] = [
	["NavPathCostFunctor iCostFunction", "Function iCostFunction"],
	[
		"view_as<NavPathCostFunctor>(GetNativeFunction(4))",
		"GetNativeFunction(4)",
	],
	[
		"return g_TerrorNavMeshNavMaxViewDistance;",
		"return view_as<int>(g_TerrorNavMeshNavMaxViewDistance);",
	],
];

async function download(name: string, path: string): Promise<string> {
	try {
		const text = await readFile(path, "utf8");
		if (text.length > 0) {
			return text;
		}
	} catch {
		// Not downloaded yet.
	}
	const response = await fetch(`${NAVMESH_URL}/${name}`);
	if (!response.ok) {
		throw new Error(
			`the NavMesh source ${name} did not download: HTTP ${response.status}`
		);
	}
	const text = await response.text();
	await writeFile(path, text, "utf8");
	return text;
}

/** The folder holding navmesh.sp (fixed) and include/navmesh.inc. */
export async function navmeshSource(): Promise<string> {
	const scripting = join(cacheRoot, "addons/sourcemod/scripting");
	await mkdir(join(scripting, "include"), { recursive: true });
	await download("include/navmesh.inc", join(scripting, "include/navmesh.inc"));
	const source = join(scripting, "navmesh.sp");
	let text = await download("navmesh.sp", source);
	for (const [from, to] of FIXES) {
		text = text.replaceAll(from, to);
	}
	await writeFile(source, text, "utf8");
	return scripting;
}

if (import.meta.main) {
	console.log(await navmeshSource());
}
