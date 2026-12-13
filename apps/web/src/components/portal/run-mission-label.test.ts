import { describe, expect, test } from "bun:test";

import { knownMissionName, runMissionLabel } from "./run-mission-label";

describe("a run's mission as players read it", () => {
	test("a Workshop mission goes by its own name, not its file", () => {
		expect(
			runMissionLabel(
				{ mission: "mvm_underworld_rc3_ug_advanced3" },
				"Underworld"
			)
		).toBe("Underworld Ug Advanced 3");
	});

	test("an Attack on Teufort route goes by its route name", () => {
		expect(knownMissionName("ctf_2fort_adv_overclock")).toBe("Overclock");
		expect(
			runMissionLabel({ mission: "ctf_2fort_adv_overclock" }, "2Fort")
		).toBe("Overclock");
	});

	test("an official mission is found by its popfile", () => {
		expect(knownMissionName("mvm_decoy")).toBe("Doe's Drill");
	});

	test("a file name the site does not know shows the map instead", () => {
		expect(runMissionLabel({ mission: "mvm_nowhere_adv_x" }, "Decoy")).toBe(
			"Decoy"
		);
		expect(runMissionLabel({ mission: "ctf_nowhere_x" }, "2Fort")).toBe(
			"2Fort"
		);
		expect(runMissionLabel({ mission: "run" }, "Decoy")).toBe("Decoy");
	});

	test("with no map known either, no file name shows", () => {
		expect(runMissionLabel({ mission: "mvm_nowhere_adv_x" }, null)).toBe(
			"this map"
		);
	});
});
