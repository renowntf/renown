// The name and map of a mission a robot file names: a stock Mann vs. Machine
// mission by its id, else any mission a run is kept under (the game reports
// the robot log's first mission that way): a Workshop mission or an Attack
// on Teufort route, as share-data's missionByTimerId finds them.

import { findMapById, MVM_MISSIONS } from "@renown/game-data";

import { missionByTimerId } from "@/lib/share-data";

export interface MissionName {
	map: string;
	name: string;
}

export function robotMissionName(id: string): MissionName {
	const stock = MVM_MISSIONS.find((entry) => entry.id === id);
	const facts = stock
		? { mapId: stock.mapId, name: stock.name }
		: missionByTimerId(id);
	if (!facts) {
		return { map: id, name: id };
	}
	const map = findMapById(facts.mapId);
	return { map: map ? map.label : facts.mapId, name: facts.name };
}
