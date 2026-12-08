import { describe, expect, test } from "bun:test";
import {
	AOT_ROUTES,
	findMapById,
	MVM_MISSIONS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

import { timerMissionId } from "@/components/records-routes";

import { robotMissionName } from "./robot-mission-name";

/** A map's label, or its id when the list has no such map. */
function mapLabel(mapId: string): string {
	const map = findMapById(mapId);
	return map ? map.label : mapId;
}

// A robot file's "First met on" names the mission the robot log reports
// (the id a run is kept under), whichever kind of mission it was.

describe("the mission a robot file names", () => {
	test("a stock mission by its id", () => {
		const [mission] = MVM_MISSIONS;
		if (!mission) {
			throw new Error("no stock mission");
		}
		expect(robotMissionName(mission.id)).toEqual({
			map: mapLabel(mission.mapId),
			name: mission.name,
		});
	});

	test("every Workshop mission and Attack on Teufort route by its run id", () => {
		const unnamed = [
			...WORKSHOP_MISSIONS.map((mission) => ({
				id: timerMissionId(mission.popfile),
				name: mission.name,
			})),
			...AOT_ROUTES.map((route) => ({
				id: timerMissionId(route.popfile),
				name: route.label,
			})),
		].filter(({ id, name }) => robotMissionName(id).name !== name);
		expect(unnamed).toEqual([]);
	});

	test("a Workshop mission names its map, not its id", () => {
		const [mission] = WORKSHOP_MISSIONS;
		if (!mission) {
			throw new Error("no Workshop mission");
		}
		const named = robotMissionName(timerMissionId(mission.popfile));
		expect(named.name).not.toBe(timerMissionId(mission.popfile));
		expect(named.map).toBe(mapLabel(mission.mapId));
	});

	test("an id no mission has stays as it is", () => {
		expect(robotMissionName("mvm_nowhere_at_all")).toEqual({
			map: "mvm_nowhere_at_all",
			name: "mvm_nowhere_at_all",
		});
	});
});
