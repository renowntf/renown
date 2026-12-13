// Writes the plugin's chat colours and the site's CSS variables from the one
// TF2 colour map, packages/game-data/src/tf2-colours.ts.
//
//   bun run generate:tf2-colours
//
// packages/game-data/src/tf2-colours.test.ts fails when either file differs.
import { writeFileSync } from "node:fs";

import {
	renderTf2ColoursCss,
	renderTf2ColoursInclude,
} from "../packages/game-data/src/tf2-colours";

const INCLUDE = "game/tf/addons/sourcemod/scripting/include/renown_colours.inc";
const CSS = "apps/web/src/styles/base/tf2-colours.css";

writeFileSync(INCLUDE, renderTf2ColoursInclude());
writeFileSync(CSS, renderTf2ColoursCss());
console.log(`wrote ${INCLUDE} and ${CSS}`);
