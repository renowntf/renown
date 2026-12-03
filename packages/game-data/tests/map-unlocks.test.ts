import { describe, expect, test } from "bun:test";

import {
	clearedMissionsByMap,
	MVM_MISSIONS,
	missionMapId,
	WORKSHOP_MISSIONS,
} from "../src/index";

const popfilesOn = (mapId: string) =>
	MVM_MISSIONS.filter((mission) => mission.mapId === mapId).map(
		(mission) => mission.popfile
	);

describe("map unlocks", () => {
	test("every stock and Workshop mission names its map", () => {
		for (const mission of [...MVM_MISSIONS, ...WORKSHOP_MISSIONS]) {
			expect(missionMapId(mission.popfile)).toBe(mission.mapId);
		}
	});

	test("each different mission on a map counts once more", () => {
		const decoy = popfilesOn("mvm_decoy");
		expect(decoy.length).toBeGreaterThan(2);
		expect(clearedMissionsByMap(decoy.slice(0, 1)).get("mvm_decoy")).toBe(1);
		expect(clearedMissionsByMap(decoy.slice(0, 3)).get("mvm_decoy")).toBe(3);
		expect(clearedMissionsByMap(decoy).get("mvm_decoy")).toBe(decoy.length);
	});

	test("the same mission cleared twice counts once", () => {
		const [first = ""] = popfilesOn("mvm_coaltown");
		expect(clearedMissionsByMap([first, first]).get("mvm_coaltown")).toBe(1);
	});

	test("clears on one map never count for another", () => {
		const counts = clearedMissionsByMap(popfilesOn("mvm_bigrock"));
		expect([...counts.keys()]).toEqual(["mvm_bigrock"]);
	});

	test("a Workshop mission counts for its community map", () => {
		const [mission] = WORKSHOP_MISSIONS;
		expect(mission).toBeDefined();
		if (mission) {
			expect(clearedMissionsByMap([mission.popfile]).get(mission.mapId)).toBe(
				1
			);
		}
	});

	test("unknown missions and no clears count nothing", () => {
		expect(clearedMissionsByMap([]).size).toBe(0);
		expect(clearedMissionsByMap(["mvm_retired_mission"]).size).toBe(0);
	});
});
