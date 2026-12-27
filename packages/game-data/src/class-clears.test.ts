import { describe, expect, test } from "bun:test";

import {
	CLASS_MISSION_CLEAR_XP_MAX,
	CLASS_MISSION_CLEAR_XP_MIN,
	CLASS_ROSTER_XP,
	CLASS_WAVE_CLEAR_XP,
	classClearClassLabel,
	classClearKey,
	classClearMissionName,
	classClearsOfRun,
	classClearXpLeft,
	classMissionClearXp,
	classRosterClear,
	missionClassClears,
	playlistEarnsClassClears,
} from "./class-clears";
import { TF_CLASS_IDS } from "./live-match";
import { findMissionWaves } from "./maps";

const STEAM = "76561198000000001";
// Doe's Drill: 8 waves.
const DECOY = "mvm_decoy";

describe("playlists", () => {
	test("fixed missions earn class clears, endless runs do not", () => {
		for (const id of ["missions", "blitz", "elite", "invasion"]) {
			expect(playlistEarnsClassClears(id)).toBe(true);
		}
		for (const id of [
			"expeditions",
			"raid",
			"escort",
			"gauntlet",
			"civilian",
			"fort",
			null,
			undefined,
			"nope",
		]) {
			expect(playlistEarnsClassClears(id)).toBe(false);
		}
	});
});

describe("XP", () => {
	test("a mission clear pays per wave, between floor and ceiling", () => {
		expect(classMissionClearXp(1)).toBe(CLASS_MISSION_CLEAR_XP_MIN);
		expect(classMissionClearXp(5)).toBe(150);
		expect(classMissionClearXp(8)).toBe(240);
		expect(classMissionClearXp(40)).toBe(CLASS_MISSION_CLEAR_XP_MAX);
	});
});

describe("classClearsOfRun", () => {
	test("each wave pays for the class it was cleared as, the mission for the last class", () => {
		const clears = classClearsOfRun(STEAM, "missions", {
			classId: "medic",
			completed: true,
			missionId: DECOY,
			waveClasses: [
				"soldier",
				"soldier",
				"medic",
				"medic",
				"medic",
				"medic",
				"medic",
				"medic",
			],
			wavesCompleted: [1, 2, 3, 4, 5, 6, 7, 8],
		});
		const waves = clears.filter((clear) => clear.kind === "wave");
		expect(waves).toHaveLength(8);
		expect(waves[0]).toEqual({
			classId: "soldier",
			key: `${STEAM}:mvm_decoy:w1:soldier`,
			kind: "wave",
			missionId: "mvm_decoy",
			wave: 1,
			xp: CLASS_WAVE_CLEAR_XP,
		});
		const mission = clears.find((clear) => clear.kind === "mission");
		expect(mission).toEqual({
			classId: "medic",
			key: `${STEAM}:mvm_decoy:medic`,
			kind: "mission",
			missionId: "mvm_decoy",
			wave: null,
			xp: 240,
		});
	});

	test("a lost or incomplete run pays its waves only", () => {
		const clears = classClearsOfRun(STEAM, "elite", {
			classId: "pyro",
			completed: false,
			missionId: DECOY,
			waveClasses: ["pyro", "pyro"],
			wavesCompleted: [1, 2],
		});
		expect(clears.map((clear) => clear.kind)).toEqual(["wave", "wave"]);
	});

	test("waves without a known class, outside the mission or repeated pay nothing", () => {
		const clears = classClearsOfRun(STEAM, "missions", {
			classId: null,
			completed: true,
			missionId: DECOY,
			waveClasses: ["sniper", null, "nobody", "sniper", "sniper"],
			wavesCompleted: [1, 2, 3, 9, 1],
		});
		expect(clears.map((clear) => clear.key)).toEqual([
			`${STEAM}:mvm_decoy:w1:sniper`,
		]);
	});

	test("an older plugin's report (no waveClasses) still pays the mission", () => {
		const clears = classClearsOfRun(STEAM, "missions", {
			classId: "spy",
			completed: true,
			missionId: DECOY,
			wavesCompleted: [1, 2, 3, 4, 5, 6, 7, 8],
		});
		expect(clears.map((clear) => clear.kind)).toEqual(["mission"]);
	});

	test("endless playlists and unknown missions pay nothing", () => {
		const run = {
			classId: "heavy",
			completed: true,
			missionId: DECOY,
			waveClasses: ["heavy"],
			wavesCompleted: [1],
		};
		expect(classClearsOfRun(STEAM, "expeditions", run)).toEqual([]);
		expect(classClearsOfRun(STEAM, "gauntlet", run)).toEqual([]);
		expect(
			classClearsOfRun(STEAM, "missions", {
				...run,
				missionId: "made_up_mission",
			})
		).toEqual([]);
	});

	test("a game server's mission id is matched like the catalogs'", () => {
		const clears = classClearsOfRun(STEAM, "missions", {
			classId: "scout",
			completed: true,
			missionId: "MVM_DECOY",
		});
		expect(clears[0]?.key).toBe(`${STEAM}:mvm_decoy:scout`);
	});
});

describe("progress", () => {
	test("stored clears group by mission and class", () => {
		const byMission = missionClassClears([
			{ classId: "medic", kind: "mission", missionId: DECOY, wave: null },
			{ classId: "medic", kind: "wave", missionId: DECOY, wave: 3 },
			{ classId: "medic", kind: "wave", missionId: DECOY, wave: 1 },
			{ classId: "medic", kind: "wave", missionId: DECOY, wave: 1 },
			{ classId: "scout", kind: "mission", missionId: DECOY, wave: null },
		]);
		expect(byMission.get("mvm_decoy")).toEqual({
			classes: ["scout", "medic"],
			missionId: "mvm_decoy",
			roster: false,
			waves: { medic: [1, 3] },
		});
	});

	test("XP left counts every class's waves, missions and the roster bonus", () => {
		const waves = findMissionWaves(DECOY) ?? 0;
		const full =
			TF_CLASS_IDS.length *
				(waves * CLASS_WAVE_CLEAR_XP + classMissionClearXp(waves)) +
			CLASS_ROSTER_XP;
		expect(classClearXpLeft(DECOY, undefined)).toBe(full);
		const some = missionClassClears([
			{ classId: "medic", kind: "mission", missionId: DECOY, wave: null },
			{ classId: "medic", kind: "wave", missionId: DECOY, wave: 1 },
		]).get("mvm_decoy");
		expect(classClearXpLeft(DECOY, some)).toBe(
			full - classMissionClearXp(waves) - CLASS_WAVE_CLEAR_XP
		);
		expect(classClearXpLeft("made_up_mission", undefined)).toBe(0);
	});

	test("keys, names and the roster bonus", () => {
		expect(classClearKey(STEAM, "MVM_Decoy", "medic", 2)).toBe(
			`${STEAM}:mvm_decoy:w2:medic`
		);
		expect(classClearMissionName(DECOY)).toBe("Doe's Drill");
		expect(classClearMissionName("made_up")).toBe("made_up");
		expect(classClearClassLabel("demoman")).toBe("Demoman");
		expect(classRosterClear(STEAM, DECOY)).toEqual({
			classId: null,
			key: `${STEAM}:mvm_decoy:roster`,
			kind: "roster",
			missionId: "mvm_decoy",
			wave: null,
			xp: CLASS_ROSTER_XP,
		});
	});
});
