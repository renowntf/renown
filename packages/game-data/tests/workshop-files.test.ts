import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	findMissionWaves,
	missionFileName,
	missionFilesConfig,
	missionNameOfFile,
	WORKSHOP_MISSIONS,
	WORKSHOP_POPULATION_FILES,
	workshopMissionFile,
} from "../src/index";
import { WORKSHOP_CATALOG_SOURCES } from "../src/workshop-catalog-sources";
import { importedWorkshopMissions } from "../src/workshop-sources";

// Every check here reads files of this repo only, so the public CI runs it.
// workshop.test.ts opens the population files themselves.

const ROOT = join(import.meta.dirname, "..", "..", "..");
const TEMPLATE = /^_(nor|int|adv|exp)_[a-z0-9_+.-]+$/;
const MANIFEST_POPFILE =
	/^([0-9a-f]{64}) {2}game\/tf\/scripts\/population\/(.+)\.pop$/;

function repoText(path: string): string {
	return readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");
}

describe("mission file names", () => {
	test("the difficulty stands right after the map's name", () => {
		const giza = "mvm_giza_b7";
		expect(missionFileName(giza, giza, "normal")).toBe(
			"mvm_giza_b7_nor_default"
		);
		expect(missionFileName("mvm_giza_b7_advanced2", giza, "advanced")).toBe(
			"mvm_giza_b7_adv_advanced2"
		);
		expect(
			missionFileName(
				"mvm_underworld_rc3_ug_normal",
				"mvm_underworld_rc3",
				"normal"
			)
		).toBe("mvm_underworld_rc3_nor_ug_normal");
	});

	test("a label the author put first is not said twice", () => {
		const map = "mvm_spacepost_rc1b";
		expect(missionFileName("adv_wormhole_wreck", map, "advanced")).toBe(
			"mvm_spacepost_rc1b_adv_wormhole_wreck"
		);
		expect(missionFileName("norm_stellar_smash", map, "normal")).toBe(
			"mvm_spacepost_rc1b_nor_stellar_smash"
		);
		expect(
			missionFileName(
				"mvm_sequoia_rc8_adv_timber_takedown",
				"mvm_sequoia_rc8",
				"advanced"
			)
		).toBe("mvm_sequoia_rc8_adv_timber_takedown");
	});

	test("every catalog mission follows the template and has its own file", () => {
		const names = new Set(WORKSHOP_MISSIONS.map((mission) => mission.popfile));
		const files = new Set<string>();
		const listed = new Set(WORKSHOP_POPULATION_FILES);
		for (const mission of WORKSHOP_MISSIONS) {
			const file = workshopMissionFile(mission);
			expect(file.startsWith(mission.mapId)).toBe(true);
			expect(file.slice(mission.mapId.length)).toMatch(TEMPLATE);
			expect(files.has(file)).toBe(false);
			files.add(file);
			expect(listed.has(file)).toBe(true);
			// A file never has the name another mission is on record with.
			expect(file === mission.popfile || !names.has(file)).toBe(true);
			expect(missionNameOfFile(file)).toBe(mission.popfile);
		}
		for (const file of WORKSHOP_POPULATION_FILES) {
			expect(files.has(file) || file.startsWith("robot_")).toBe(true);
		}
		expect(missionNameOfFile("mvm_decoy_advanced")).toBe("mvm_decoy_advanced");
	});

	test("the record keeps the Renown name", () => {
		const mission = WORKSHOP_MISSIONS.find(
			(entry) => workshopMissionFile(entry) === "mvm_newnormandy_exp_d-day"
		);
		expect(mission?.popfile).toBe("mvm_newnormandy_d-day");
		expect(findMissionWaves("mvm_newnormandy_d-day")).toBe(mission?.waves ?? 0);
	});

	test("the plugin's config is the one the catalog gives", () => {
		expect(
			repoText("game/tf/addons/sourcemod/configs/renown_mission_files.cfg")
		).toBe(missionFilesConfig(WORKSHOP_MISSIONS));
	});

	test("every mission has its source, and the site does not carry it (#322)", () => {
		expect(WORKSHOP_CATALOG_SOURCES.map((source) => source.popfile)).toEqual(
			WORKSHOP_MISSIONS.map((mission) => mission.popfile)
		);
		for (const source of WORKSHOP_CATALOG_SOURCES) {
			expect(source.licence.length).toBeGreaterThan(0);
			expect(source.downloadUrl.startsWith("https://")).toBe(true);
			expect(source.bytes).toBeGreaterThan(0);
		}
		for (const mission of WORKSHOP_MISSIONS) {
			expect(mission).not.toHaveProperty("licence");
			expect(mission).not.toHaveProperty("sha256");
		}
	});

	test("the TF2 file list has every population file, with the catalog's hash", () => {
		const hashes = new Map<string, string>();
		for (const line of repoText("tools/tf-assets/manifest.txt").split("\n")) {
			const [, sha256, file] = MANIFEST_POPFILE.exec(line) ?? [];
			if (sha256 && file) {
				hashes.set(file, sha256);
			}
		}
		expect([...hashes.keys()].sort()).toEqual(
			[...WORKSHOP_POPULATION_FILES].sort()
		);
		for (const mission of importedWorkshopMissions()) {
			expect(hashes.get(workshopMissionFile(mission))).toBe(mission.sha256);
		}
	});
});
