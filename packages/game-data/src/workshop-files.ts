// The population file names of the Workshop missions. A file is named
// mvm_<map>_<nor|int|adv|exp>_<mission>, so TF2's own mission lists show how
// hard a mission is (#315). Most missions joined the catalog under the name
// their author gave the file. That name stays the mission's Renown name
// (`popfile`), which stats, contracts, playlists and the API use; only the
// file is named after the template. Game servers read which file is whose from
// configs/renown_mission_files.cfg (renown/mission_files.inc).

import type { MvmMissionDifficulty } from "./mvm-missions";
import type { WorkshopMissionDefinition } from "./workshop";
import { WORKSHOP_CATALOG_MISSIONS } from "./workshop-catalog";
import { popfileSuffixTokens } from "./workshop-popfile";

/** The template has four labels: a nightmare mission is an expert one to it. */
const FILE_LABELS: Readonly<Record<MvmMissionDifficulty, string>> = {
	advanced: "adv",
	expert: "exp",
	intermediate: "int",
	nightmare: "exp",
	normal: "nor",
};
/** A label an author already put first, which the template's label replaces. */
const AUTHOR_LABEL = /^(nor|norm|int|adv|exp|ngt)$/;

/** The mission's file name after the template, without ".pop". */
export function missionFileName(
	popfile: string,
	mapId: string,
	difficulty: MvmMissionDifficulty
): string {
	const [first, ...rest] = popfileSuffixTokens(popfile, mapId);
	const words =
		first === undefined || AUTHOR_LABEL.test(first) ? rest : [first, ...rest];
	return [
		mapId.toLowerCase(),
		FILE_LABELS[difficulty],
		words.join("_") || "default",
	].join("_");
}

/** The file of a catalog mission, without ".pop". */
export function workshopMissionFile(
	mission: Pick<WorkshopMissionDefinition, "difficulty" | "mapId" | "popfile">
): string {
	return missionFileName(mission.popfile, mission.mapId, mission.difficulty);
}

const NAME_BY_FILE = new Map(
	WORKSHOP_CATALOG_MISSIONS.map((mission) => [
		workshopMissionFile(mission),
		mission.popfile,
	])
);

/** The Renown name behind a population file: the file's own name for the rest. */
export function missionNameOfFile(file: string): string {
	return NAME_BY_FILE.get(file) ?? file;
}

/**
 * configs/renown_mission_files.cfg: the file of every mission whose Renown
 * name is not the file's name.
 */
export function missionFilesConfig(
	missions: readonly WorkshopMissionDefinition[]
): string {
	const lines = missions
		.map((mission): [string, string] => [
			mission.popfile,
			workshopMissionFile(mission),
		])
		.filter(([name, file]) => name !== file)
		.map(([name, file]) => `\t"${name}" "${file}"\n`);
	return `// The file of every Workshop mission whose name on record is older than the
// name template mvm_<map>_<nor|int|adv|exp>_<mission> (#315): the mission's
// Renown name, then its population file. Stats, contracts and playlists keep
// the Renown name. tools/workshop-import.ts writes this file; do not edit it.
"RenownMissionFiles"
{
${lines.join("")}}
`;
}
