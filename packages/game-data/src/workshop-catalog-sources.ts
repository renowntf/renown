// Written by tools/workshop-import.ts from tools/workshop-sources.json.
// Do not edit by hand: change the sources file and run the tool.

import { WORKSHOP_CATALOG_SOURCES_1 } from "./workshop-catalog/sources-1";
import { WORKSHOP_CATALOG_SOURCES_2 } from "./workshop-catalog/sources-2";
import { WORKSHOP_CATALOG_SOURCES_3 } from "./workshop-catalog/sources-3";
import { WORKSHOP_CATALOG_SOURCES_4 } from "./workshop-catalog/sources-4";
import { WORKSHOP_CATALOG_SOURCES_5 } from "./workshop-catalog/sources-5";
import { WORKSHOP_CATALOG_SOURCES_6 } from "./workshop-catalog/sources-6";
import type { WorkshopMissionSource } from "./workshop-sources";

/** The file of every mission in WORKSHOP_CATALOG_MISSIONS, in its order. */
export const WORKSHOP_CATALOG_SOURCES: readonly WorkshopMissionSource[] = [
	...WORKSHOP_CATALOG_SOURCES_1,
	...WORKSHOP_CATALOG_SOURCES_2,
	...WORKSHOP_CATALOG_SOURCES_3,
	...WORKSHOP_CATALOG_SOURCES_4,
	...WORKSHOP_CATALOG_SOURCES_5,
	...WORKSHOP_CATALOG_SOURCES_6,
];
