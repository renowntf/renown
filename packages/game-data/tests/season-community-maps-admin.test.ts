import { describe, expect, test } from "bun:test";

import {
	adminWorkshopMapOn,
	adminWorkshopMissionOn,
	getPortalSnapshot,
	MAPS,
	type MapPoolConfig,
	MVM_MISSIONS,
	WORKSHOP_MISSIONS,
	withAdminWorkshopMap,
	withAdminWorkshopMission,
} from "../src/index";

const LAUNCH = new Date("2026-12-01T00:00:00.000Z");
const STORED: MapPoolConfig = {
	enabledMapIds: MAPS.map((map) => map.id),
	enabledMissionIds: MVM_MISSIONS.map((mission) => mission.popfile),
};
const coastrockMissions = WORKSHOP_MISSIONS.filter(
	(mission) => mission.mapId === "mvm_coastrock_rc3"
);
const gizaMissions = WORKSHOP_MISSIONS.filter(
	(mission) => mission.mapId === "mvm_giza_b7"
);

describe("Admin's Community maps switches", () => {
	test("a lineup map is ticked until Admin switches it off", () => {
		expect(adminWorkshopMapOn(STORED, "mvm_coastrock_rc3")).toBe(true);
		expect(adminWorkshopMapOn(STORED, "mvm_giza_b7")).toBe(false);
		const off = withAdminWorkshopMap(STORED, "mvm_coastrock_rc3", false);
		expect(off.disabledMapIds).toEqual(["mvm_coastrock_rc3"]);
		expect(adminWorkshopMapOn(off, "mvm_coastrock_rc3")).toBe(false);
		const snapshot = getPortalSnapshot(LAUNCH, off);
		expect(
			snapshot.missionCatalog.some((m) => m.mapId === "mvm_coastrock_rc3")
		).toBe(false);
	});

	test("ticking a lineup map clears the switch and waits for its season", () => {
		const off = withAdminWorkshopMap(STORED, "mvm_coastrock_rc3", false);
		const on = withAdminWorkshopMap(off, "mvm_coastrock_rc3", true);
		expect(on.disabledMapIds).toEqual([]);
		expect(on.enabledMapIds).toEqual(STORED.enabledMapIds);
		const before = getPortalSnapshot(new Date(LAUNCH.getTime() - 1), on);
		expect(
			before.missionCatalog.some((m) => m.mapId === "mvm_coastrock_rc3")
		).toBe(false);
		const after = getPortalSnapshot(LAUNCH, on);
		expect(
			after.missionCatalog.filter((m) => m.mapId === "mvm_coastrock_rc3")
		).toHaveLength(coastrockMissions.length);
	});

	test("unticking a lineup map that is already in the lists takes it out", () => {
		const merged: MapPoolConfig = {
			...STORED,
			enabledMapIds: [...STORED.enabledMapIds, "mvm_coastrock_rc3"],
			enabledMissionIds: [
				...STORED.enabledMissionIds,
				...coastrockMissions.map((mission) => mission.popfile),
			],
		};
		const off = withAdminWorkshopMap(merged, "mvm_coastrock_rc3", false);
		expect(off.enabledMapIds).toEqual(STORED.enabledMapIds);
		expect(off.enabledMissionIds).toEqual(STORED.enabledMissionIds);
	});

	test("a lineup mission switches through the disabled list", () => {
		const [mission] = coastrockMissions;
		if (!mission) {
			throw new Error("No Coastrock mission");
		}
		expect(adminWorkshopMissionOn(STORED, mission)).toBe(true);
		const off = withAdminWorkshopMission(STORED, mission, false);
		expect(off.disabledMissionIds).toEqual([mission.popfile]);
		expect(adminWorkshopMissionOn(off, mission)).toBe(false);
		const on = withAdminWorkshopMission(off, mission, true);
		expect(on.disabledMissionIds).toEqual([]);
		expect(on.enabledMissionIds).toEqual(STORED.enabledMissionIds);
	});

	test("other Workshop maps keep the enabled lists", () => {
		const on = withAdminWorkshopMap(STORED, "mvm_giza_b7", true);
		expect(on.disabledMapIds).toEqual([]);
		expect(on.enabledMapIds).toContain("mvm_giza_b7");
		for (const mission of gizaMissions) {
			expect(on.enabledMissionIds).toContain(mission.popfile);
			expect(adminWorkshopMissionOn(on, mission)).toBe(true);
		}
		const off = withAdminWorkshopMap(on, "mvm_giza_b7", false);
		expect(off.disabledMapIds).toEqual([]);
		expect(off.enabledMapIds).toEqual(STORED.enabledMapIds);
		expect(off.enabledMissionIds).toEqual(STORED.enabledMissionIds);
	});
});
