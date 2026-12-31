// Where each Workshop mission's population file came from, and its size and
// hash. Only the import tool (tools/workshop-import.ts) and the tests read
// this, so index.ts does not export it: the site never carries it (#322).

import type { WorkshopMissionDefinition } from "./workshop";
import { WORKSHOP_CATALOG_MISSIONS } from "./workshop-catalog";
import { WORKSHOP_CATALOG_SOURCES } from "./workshop-catalog-sources";

export interface WorkshopMissionSource {
	bytes: number;
	/** Where the import tool downloads the population file from. */
	downloadUrl: string;
	/** The terms the source states for the file, in its own words. */
	licence: string;
	/** The mission it belongs to. */
	popfile: string;
	/** SHA-256 of the population file the catalog was built from. */
	sha256: string;
}

/** A mission with everything the import tool knows about it. */
export type ImportedWorkshopMission = WorkshopMissionDefinition &
	WorkshopMissionSource;

/** Every mission of the catalog with its source, in the catalog's order. */
export function importedWorkshopMissions(): ImportedWorkshopMission[] {
	const sources = new Map(
		WORKSHOP_CATALOG_SOURCES.map((source) => [source.popfile, source])
	);
	return WORKSHOP_CATALOG_MISSIONS.map((mission) => {
		const source = sources.get(mission.popfile);
		if (!source) {
			throw new Error(`No source for the mission ${mission.popfile}`);
		}
		return { ...mission, ...source };
	});
}
