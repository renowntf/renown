// Builds the Workshop catalog (packages/game-data/src/workshop-catalog.ts
// and its data files in workshop-catalog/, with workshop-catalog-sources.ts)
// from tools/workshop-sources.json.
//
// A Steam Workshop map carries only the map. Its missions (population files)
// are published by their authors as a download link on the Workshop page.
// This tool reads the map's facts from Steam, downloads the mission archive
// from that link, checks every population file, copies the good ones to
// game/tf/scripts/population and writes the catalog.
//
//   bun tools/workshop-import.ts discover   list popular maps not in the sources
//   bun tools/workshop-import.ts import     build the catalog from the sources
//   bun tools/workshop-import.ts check      compare the catalog with Steam
//   bun tools/workshop-import.ts icons      give the stored files the wave bar
//                                           pictures the import gives today
//
// See docs/internal/workshop-maps.mdx for the season routine.
//
// The code is in tools/workshop-import/: config (paths, sources, command
// line), steam, import-map, catalog, run-import, icons, discover and check.

import { runCheck } from "./workshop-import/check";
import { parseOptions } from "./workshop-import/config";
import { runDiscover } from "./workshop-import/discover";
import { runIcons } from "./workshop-import/icons";
import { runImport } from "./workshop-import/run-import";

const options = parseOptions(process.argv.slice(2));
if (options.command === "discover") {
	await runDiscover(options);
} else if (options.command === "check") {
	await runCheck();
} else if (options.command === "icons") {
	await runIcons(options);
} else {
	await runImport(options);
}
