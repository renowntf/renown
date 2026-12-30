// The people behind the Workshop catalog (workshop.ts): one creator per Steam
// account, with every map and mission of theirs that Renown carries. A map
// names its authors' Steam accounts. A mission only names its author in
// words, so it counts for the one map author of that name; a mission by
// anybody else keeps the name and has no creator.

import {
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	type WorkshopMapDefinition,
	type WorkshopMissionDefinition,
} from "./workshop";

/** A creator and their part of the catalog. */
export interface WorkshopCreator {
	maps: readonly WorkshopMapDefinition[];
	missions: readonly WorkshopMissionDefinition[];
	/** Their name as the catalog credits them. */
	name: string;
	steamId: string;
}

/** The page of every creator, and of one. */
export const CREATORS_HREF = "/creators";
export function creatorHref(steamId: string): string {
	return `/creators/${encodeURIComponent(steamId)}`;
}

/** A name without the signs around it: "✪ Mo_" is "mo_". */
function plainName(name: string): string {
	return name
		.replace(/[^\p{L}\p{N}\p{P}\s]/gu, "")
		.trim()
		.toLowerCase();
}

/** The people a mission's author line names: "Alias and Hydrogen" is two. */
function namesIn(author: string): string[] {
	return author.split(/ and |, /).map(plainName).filter(Boolean);
}

interface Entry {
	maps: WorkshopMapDefinition[];
	missions: WorkshopMissionDefinition[];
	name: string;
	steamId: string;
}

function readCatalog(): ReadonlyMap<string, WorkshopCreator> {
	const creators = new Map<string, Entry>();
	const idsOfName = new Map<string, Set<string>>();
	for (const map of WORKSHOP_MAPS) {
		for (const [index, steamId] of map.authorIds.entries()) {
			const name = map.authors[index] ?? steamId;
			const entry = creators.get(steamId) ?? {
				maps: [],
				missions: [],
				name,
				steamId,
			};
			entry.maps.push(map);
			creators.set(steamId, entry);
			const plain = plainName(name);
			idsOfName.set(
				plain,
				(idsOfName.get(plain) ?? new Set<string>()).add(steamId)
			);
		}
	}
	for (const mission of WORKSHOP_MISSIONS) {
		for (const name of namesIn(mission.author)) {
			const ids = [...(idsOfName.get(name) ?? [])];
			// Two people of one name: nobody is guessed.
			const entry = ids.length === 1 ? creators.get(ids[0] ?? "") : undefined;
			entry?.missions.push(mission);
		}
	}
	return creators;
}

const CREATORS = readCatalog();

/** Every creator in the catalog, the ones with the most in it first. */
export const WORKSHOP_CREATORS: readonly WorkshopCreator[] = [
	...CREATORS.values(),
].sort(
	(a, b) =>
		b.maps.length + b.missions.length - (a.maps.length + a.missions.length) ||
		a.name.localeCompare(b.name, "en")
);

export function findWorkshopCreator(
	steamId: string
): WorkshopCreator | undefined {
	return CREATORS.get(steamId);
}

/** The ids of the catalog maps this Steam account made. */
export function workshopMapsMadeBy(steamId: string): string[] {
	return (CREATORS.get(steamId)?.maps ?? []).map((map) => map.id);
}
