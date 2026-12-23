import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
	DEFAULT_ADMIN_CONFIG,
	enabledWorkshopMissions,
	findMapById,
	findMissionWaves,
	findWorkshopMap,
	getPlaylistStates,
	getPortalSnapshot,
	MAPS,
	MAX_SERVER_CONTRACTS,
	MVM_MISSIONS,
	WORKSHOP_MAPS,
	WORKSHOP_MISSION_CONTRACTS,
	WORKSHOP_MISSIONS,
	WORKSHOP_POPULATION_FILES,
	withWorkshopContracts,
	workshopCredit,
	workshopItemUrl,
	workshopMissionContractId,
	workshopMissionFile,
} from "../src/index";
import { withTf2ClassIcons } from "../src/workshop-icons";
import {
	difficultyFromPopfileName,
	fallbackMissionName,
	missionDownloadLink,
	summarizePopfile,
} from "../src/workshop-popfile";

const NOW = new Date("2026-11-27T10:30:00.000Z");
const POPULATION_DIR = join(
	import.meta.dirname,
	"..",
	"..",
	"..",
	"game",
	"tf",
	"scripts",
	"population"
);
/** AOT's missions (the space missions among them) live in the AOT repo, and a
 * server gets them from the pinned AOT checkout (tools/aot-files.ts). The
 * checkout is AOT_DIR, else .vendor-cache/aot: `bun run aot:fetch` makes it. */
const AOT_POPULATION_DIR = join(
	process.env.AOT_DIR ??
		join(import.meta.dirname, "..", "..", "..", ".vendor-cache", "aot"),
	"scripts",
	"population"
);
const POPULATION_DIRS = [POPULATION_DIR, AOT_POPULATION_DIR];

/** Where a server gets this population file from: Renown's own, else AOT's. */
function popfilePath(name: string): string {
	const file = `${name}.pop`;
	const found = POPULATION_DIRS.find((dir) => existsSync(join(dir, file)));
	return join(found ?? POPULATION_DIR, file);
}
const MAP_NAME = /^[a-z0-9_]{1,64}$/;
const POPFILE_NAME = /^[a-z0-9_+.-]{1,96}$/;
const WORKSHOP_ID = /^\d{6,20}$/;
const CONTRACT_ID = /^[a-z0-9-]{1,96}$/;

const POPFILE = `
// A comment with a brace { that must not count
#base robot_giant.pop
#base "robot_caustic.pop"
WaveSchedule
{
	StartingCurrency 400
	Templates
	{
		T_Wave { Class Scout }
	}
	Mission { Objective Sniper Where spawnbot }
	Wave
	{
		WaveSpawn { TotalCount 4 TFBot { Class Soldier Name "Wave {1}" } }
	}
	Wave
	{
		WaveSpawn
		{
			Tank { Health 20000 }
		}
	}
}
`;

describe("population files", () => {
	test("counts waves, finds Tanks and lists the files it builds on", () => {
		expect(summarizePopfile(POPFILE)).toEqual({
			bases: ["robot_giant", "robot_caustic"],
			hasTank: true,
			waves: 2,
		});
	});

	test("a template file has no waves", () => {
		expect(
			summarizePopfile("WaveSchedule { Templates { T_A { Class Heavy } } }")
		).toEqual({ bases: [], hasTank: false, waves: 0 });
	});

	test("a file with unmatched braces is refused", () => {
		expect(summarizePopfile("WaveSchedule { Wave { ")).toBeNull();
		expect(summarizePopfile("WaveSchedule { } }")).toBeNull();
	});

	test("reads the difficulty from the file name", () => {
		const map = "mvm_giza_b7";
		expect(difficultyFromPopfileName("mvm_giza_b7", map)).toBe("normal");
		expect(difficultyFromPopfileName("mvm_giza_b7_advanced2", map)).toBe(
			"advanced"
		);
		expect(difficultyFromPopfileName("mvm_giza_b7_expert1", map)).toBe(
			"expert"
		);
		expect(difficultyFromPopfileName("mvm_giza_b7_intermediate1", map)).toBe(
			"intermediate"
		);
		expect(difficultyFromPopfileName("mvm_giza_b7_adv_sandstorm", map)).toBe(
			"advanced"
		);
		// "advanced" inside a map name is not a difficulty.
		expect(
			difficultyFromPopfileName("mvm_advanced_lab", "mvm_advanced_lab")
		).toBe("normal");
	});

	test("names a mission whose title is not on record", () => {
		const map = "mvm_giza_b7";
		expect(
			fallbackMissionName("mvm_giza_b7_advanced2", map, "Giza", "advanced")
		).toBe("Giza Advanced 2");
		expect(
			fallbackMissionName("mvm_giza_b7_expert1", map, "Giza", "expert")
		).toBe("Giza Expert");
		// The number in the map's own name is not a mission number.
		expect(fallbackMissionName("mvm_giza_b7", map, "Giza", "normal")).toBe(
			"Giza Normal"
		);
		expect(
			fallbackMissionName(
				"mvm_underworld_rc3_ug_advanced2",
				"mvm_underworld_rc3",
				"Underworld",
				"advanced"
			)
		).toBe("Underworld Ug Advanced 2");
		expect(
			fallbackMissionName(
				"adv_wormhole_wreck",
				"mvm_spacepost_rc1b",
				"Spacepost",
				"advanced"
			)
		).toBe("Wormhole Wreck");
	});
});

describe("mission links", () => {
	test("a Google Drive file link becomes a direct download", () => {
		expect(
			missionDownloadLink(
				"https://drive.google.com/file/d/1tZpw-pSp_KHY/view?usp=drive_link"
			)
		).toEqual({
			kind: "download",
			url: "https://drive.usercontent.google.com/download?id=1tZpw-pSp_KHY&export=download&confirm=t",
		});
	});

	test("a Dropbox link downloads instead of opening a page", () => {
		const link = missionDownloadLink(
			"https://www.dropbox.com/s/abc/mvm_giza_b7_resources.zip?dl=0"
		);
		expect(link).toEqual({
			kind: "download",
			url: "https://www.dropbox.com/s/abc/mvm_giza_b7_resources.zip?dl=1",
		});
	});

	test("TF2Maps and Steam pages are left to a person", () => {
		expect(
			missionDownloadLink("https://tf2maps.net/downloads/powerplant.147/").kind
		).toBe("manual");
		expect(
			missionDownloadLink(
				"https://steamcommunity.com/sharedfiles/filedetails/?id=3555969366"
			).kind
		).toBe("manual");
		expect(missionDownloadLink("javascript:alert(1)").kind).toBe("manual");
		expect(missionDownloadLink("not a link").kind).toBe("manual");
	});
});

describe("workshop catalog", () => {
	test("has the first maps and missions", () => {
		expect(WORKSHOP_MAPS.length).toBeGreaterThanOrEqual(8);
		expect(WORKSHOP_MISSIONS.length).toBeGreaterThanOrEqual(
			WORKSHOP_MAPS.length
		);
	});

	test("every map has a safe name, a Workshop id and at least one mission", () => {
		const stock = new Set<string>(MAPS.map((map) => map.id));
		const ids = new Set<string>();
		const workshopIds = new Set<string>();
		for (const map of WORKSHOP_MAPS) {
			expect(map.id).toMatch(MAP_NAME);
			expect(map.workshopId).toMatch(WORKSHOP_ID);
			expect(stock.has(map.id)).toBe(false);
			expect(ids.has(map.id)).toBe(false);
			expect(workshopIds.has(map.workshopId)).toBe(false);
			ids.add(map.id);
			workshopIds.add(map.workshopId);
			expect(map.label.length).toBeGreaterThan(0);
			expect(Number.isNaN(Date.parse(map.updatedAt))).toBe(false);
			expect(
				WORKSHOP_MISSIONS.some((mission) => mission.mapId === map.id)
			).toBe(true);
			expect(findWorkshopMap(map.id)).toBe(map);
		}
	});

	test("mission names are unique on their map", () => {
		const seen = new Set<string>();
		for (const mission of WORKSHOP_MISSIONS) {
			const key = `${mission.mapId}:${mission.name.toLowerCase()}`;
			expect(seen.has(key)).toBe(false);
			seen.add(key);
		}
	});

	test("every mission belongs to a catalog map and clashes with no stock mission", () => {
		const stock = new Set(MVM_MISSIONS.map((mission) => mission.popfile));
		const seen = new Set<string>();
		for (const mission of WORKSHOP_MISSIONS) {
			expect(mission.popfile).toMatch(POPFILE_NAME);
			expect(mission.id).toBe(mission.popfile);
			expect(findWorkshopMap(mission.mapId)).toBeDefined();
			expect(stock.has(mission.popfile)).toBe(false);
			expect(seen.has(mission.popfile)).toBe(false);
			seen.add(mission.popfile);
			expect(mission.waves).toBeGreaterThan(0);
			expect(mission.name.length).toBeGreaterThan(0);
			expect(mission.licence.length).toBeGreaterThan(0);
			expect(mission.downloadUrl.startsWith("https://")).toBe(true);
		}
	});

	test("the population files on disk are the ones the catalog was built from", () => {
		for (const mission of WORKSHOP_MISSIONS) {
			const path = popfilePath(workshopMissionFile(mission));
			expect(existsSync(path)).toBe(true);
			const bytes = readFileSync(path);
			expect(bytes.length).toBe(mission.bytes);
			expect(createHash("sha256").update(bytes).digest("hex")).toBe(
				mission.sha256
			);
			expect(summarizePopfile(bytes.toString("utf8"))?.waves).toBe(
				mission.waves
			);
		}
	});

	test("every robot has a wave bar picture TF2 has", () => {
		for (const name of WORKSHOP_POPULATION_FILES) {
			const text = readFileSync(popfilePath(name), "latin1");
			expect({ name, swaps: withTf2ClassIcons(text).swaps }).toEqual({
				name,
				swaps: [],
			});
		}
	});

	test("every file the catalog lists is on disk", () => {
		expect(WORKSHOP_POPULATION_FILES.length).toBeGreaterThanOrEqual(
			WORKSHOP_MISSIONS.length
		);
		const listed = new Set(WORKSHOP_POPULATION_FILES);
		for (const mission of WORKSHOP_MISSIONS) {
			expect(listed.has(workshopMissionFile(mission))).toBe(true);
		}
		for (const name of WORKSHOP_POPULATION_FILES) {
			expect(name).toMatch(POPFILE_NAME);
			expect(existsSync(popfilePath(name))).toBe(true);
		}
	});

	test("every file a mission builds on is on disk too", () => {
		const stockBases = new Set([
			"robot_standard",
			"robot_giant",
			"robot_gatebot",
		]);
		for (const mission of WORKSHOP_MISSIONS) {
			const text = readFileSync(
				popfilePath(workshopMissionFile(mission)),
				"utf8"
			);
			for (const base of summarizePopfile(text)?.bases ?? []) {
				if (!stockBases.has(base)) {
					expect(existsSync(popfilePath(base))).toBe(true);
				}
			}
		}
	});

	test("a game server's run report finds the mission's wave count", () => {
		for (const mission of WORKSHOP_MISSIONS) {
			const reported = mission.popfile.replaceAll(/[^a-z0-9_-]/g, "-");
			expect(findMissionWaves(reported)).toBe(mission.waves);
		}
		expect(findMissionWaves("mvm_decoy_advanced")).toBe(8);
		expect(findMissionWaves("not-a-mission")).toBeUndefined();
	});

	test("contract ids are valid and unique", () => {
		const ids = WORKSHOP_MISSION_CONTRACTS.map((contract) => contract.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of ids) {
			expect(id).toMatch(CONTRACT_ID);
		}
		expect(workshopMissionContractId("mvm_giza_b7_advanced1")).toBe(
			"mission-mvm-giza-b7-advanced1-complete"
		);
	});

	test("credits and links read well", () => {
		expect(workshopCredit([])).toBe("");
		expect(workshopCredit(["A"])).toBe("by A");
		expect(workshopCredit(["A", "B"])).toBe("by A and B");
		expect(workshopCredit(["A", "B", "C", "D"])).toBe("by A, B and 2 more");
		expect(workshopItemUrl("512422248")).toBe(
			"https://steamcommunity.com/sharedfiles/filedetails/?id=512422248"
		);
	});
});

describe("workshop maps in the rotation", () => {
	const [map] = WORKSHOP_MAPS;
	const missions = WORKSHOP_MISSIONS.filter(
		(mission) => mission.mapId === map?.id
	);

	test("Workshop maps are off until an operator turns them on", () => {
		const enabled = new Set(DEFAULT_ADMIN_CONFIG.enabledMapIds);
		for (const entry of WORKSHOP_MAPS) {
			expect(enabled.has(entry.id)).toBe(false);
		}
		const snapshot = getPortalSnapshot(NOW);
		expect(
			snapshot.missionCatalog.some((mission) => findWorkshopMap(mission.mapId))
		).toBe(false);
		for (const state of getPlaylistStates(NOW)) {
			for (const entry of state.current.entries) {
				expect(entry.workshopId).toBeNull();
			}
		}
	});

	test("a mission needs its map and itself turned on", () => {
		if (!map) {
			throw new Error("The catalog is empty");
		}
		const popfiles = missions.map((mission) => mission.popfile);
		expect(enabledWorkshopMissions([map.id], [])).toEqual([]);
		expect(enabledWorkshopMissions([], popfiles)).toEqual([]);
		expect(enabledWorkshopMissions([map.id], popfiles)).toEqual(missions);
	});

	test("a Workshop-only rotation sends game servers the Workshop id", () => {
		if (!map) {
			throw new Error("The catalog is empty");
		}
		const config = {
			enabledMapIds: [map.id],
			enabledMissionIds: missions.map((mission) => mission.popfile),
			operation: {
				...DEFAULT_ADMIN_CONFIG.operation,
				rotationPool: "stock" as const,
			},
		};
		const state = getPlaylistStates(NOW, config).find(
			(entry) => entry.playlist.id === "missions"
		);
		expect(state).toBeDefined();
		for (const entry of state?.current.entries ?? []) {
			expect(entry.mapId).toBe(map.id);
			expect(entry.workshopId).toBe(map.workshopId);
			expect(entry.mapLabel).toBe(map.label);
			expect(
				missions.some((mission) => mission.popfile === entry.popfile)
			).toBe(true);
		}
		const snapshot = getPortalSnapshot(NOW, config);
		expect(snapshot.missionCatalog).toEqual(missions);
		const contractIds = new Set(
			snapshot.missionContracts.map((contract) => contract.id)
		);
		for (const mission of missions) {
			expect(contractIds.has(workshopMissionContractId(mission.popfile))).toBe(
				true
			);
		}
	});

	test("the site finds a Workshop map like any other", () => {
		if (!map) {
			throw new Error("The catalog is empty");
		}
		const found = findMapById(map.id);
		expect(found?.label).toBe(map.label);
		expect(found?.source).toBe("workshop");
		expect(found?.modes).toContain("rift");
	});

	test("the whole catalog fits on a game server with every stock contract", () => {
		expect(
			DEFAULT_ADMIN_CONFIG.contracts.length + WORKSHOP_MISSIONS.length
		).toBeLessThanOrEqual(MAX_SERVER_CONTRACTS);
	});

	test("contracts never grow past what a game server tracks", () => {
		const full = Array.from(
			{ length: MAX_SERVER_CONTRACTS - 1 },
			(_, index) => ({
				id: `filler-${index}`,
			})
		);
		const all = withWorkshopContracts(
			full,
			WORKSHOP_MAPS.map((entry) => entry.id),
			WORKSHOP_MISSIONS.map((mission) => mission.popfile)
		);
		expect(all.length).toBe(MAX_SERVER_CONTRACTS);
		expect(withWorkshopContracts(full, [], [])).toBe(full);
	});
});
