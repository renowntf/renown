// The site's "which missions are cleared" helper (apps/web), tested here with
// the other game-data tests: the web app has no test runner of its own.
import { describe, expect, test } from "bun:test";

import type { PlaylistEntry, PortalSnapshot } from "../src/index";
import { getPortalSnapshot } from "../src/index";

import {
	clearedEntryIds,
	clearedMissionIds,
	everClearedMissionIds,
	isEntryCleared,
} from "../../../apps/web/src/components/mission-progress";

type Contract = PortalSnapshot["missionContracts"][number];

function contract(overrides: Partial<Contract>): Contract {
	return {
		cadence: "season",
		description: "",
		goal: 1,
		id: "mission-mvm-decoy-complete",
		mapId: "mvm_decoy",
		mission: "mvm_decoy",
		mode: "rift",
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "missionsCompleted",
		title: "",
		...overrides,
	};
}

function entry(overrides: Partial<PlaylistEntry>): PlaylistEntry {
	return {
		aotRouteId: null,
		aotSide: null,
		contractId: null,
		difficulty: "normal",
		id: "missions:mvm_decoy",
		mapId: "mvm_decoy",
		mapLabel: "Decoy",
		mode: "rift",
		objective: "none",
		popfile: "mvm_decoy",
		startWave: 1,
		subtitle: "",
		title: "Doe's Drill",
		waves: 8,
		workshopId: null,
		...overrides,
	};
}

describe("clearedMissionIds", () => {
	test("counts only finished missionsCompleted contracts", () => {
		const cleared = clearedMissionIds({
			missionContracts: [
				contract({ progress: 1 }),
				contract({
					id: "mission-mvm-bigrock-complete",
					mission: "mvm_bigrock",
					progress: 0,
				}),
				contract({
					id: "mission-mvm-coaltown-final-wave",
					mission: "mvm_coaltown",
					progress: 1,
					statKey: "wavesCleared",
				}),
				contract({
					goal: 3,
					id: "mission-mvm-mannworks-complete",
					mission: "mvm_mannworks",
					progress: 5,
				}),
			],
		});
		expect([...cleared].sort()).toEqual(["mvm_decoy", "mvm_mannworks"]);
	});

	test("an empty or guest snapshot clears nothing", () => {
		expect(clearedMissionIds({ missionContracts: [] }).size).toBe(0);
		expect(clearedMissionIds(getPortalSnapshot(new Date())).size).toBe(0);
	});
});

// The clear contracts start over each season; the API's list does not.
describe("everClearedMissionIds", () => {
	const missionContracts = [
		contract({ progress: 0 }),
		contract({
			id: "mission-mvm-bigrock-complete",
			mission: "mvm_bigrock",
			progress: 1,
		}),
	];

	test("counts a clear from the API's list or from a contract", () => {
		const cleared = everClearedMissionIds({
			clearedMissions: ["mvm_decoy"],
			missionContracts,
		});
		expect([...cleared].sort()).toEqual(["mvm_bigrock", "mvm_decoy"]);
	});

	test("an older API sends no list: the contracts count alone", () => {
		expect([...everClearedMissionIds({ missionContracts })]).toEqual([
			"mvm_bigrock",
		]);
	});

	test("the Play screen's ticks follow the contracts only", () => {
		const snapshot = { clearedMissions: ["mvm_decoy"], missionContracts };
		expect(clearedEntryIds([entry({})], snapshot).size).toBe(0);
	});
});

describe("isEntryCleared", () => {
	const snapshot = {
		missionContracts: [
			contract({ progress: 1 }),
			contract({
				goal: 6,
				id: "weekly-aot-route-a-rift",
				mission: "aot_route_a",
				progress: 6,
				statKey: "wavesCleared",
			}),
			contract({
				goal: 6,
				id: "weekly-aot-route-a-long-rift",
				mission: "aot_route_a_long",
				progress: 2,
				statKey: "wavesCleared",
			}),
		],
	};

	test("a mission is cleared by its population file", () => {
		expect(isEntryCleared(entry({}), snapshot)).toBe(true);
		expect(isEntryCleared(entry({ popfile: "mvm_bigrock" }), snapshot)).toBe(
			false
		);
	});

	test("an Expedition never counts as cleared", () => {
		expect(isEntryCleared(entry({ mode: "expedition" }), snapshot)).toBe(false);
	});

	test("an Attack on Teufort route counts once a run reached every wave", () => {
		expect(
			isEntryCleared(
				entry({ aotRouteId: "route-a", popfile: "aot_route_a" }),
				snapshot
			)
		).toBe(true);
		expect(
			isEntryCleared(
				entry({ aotRouteId: "route-a-long", popfile: "aot_route_a_long" }),
				snapshot
			)
		).toBe(false);
	});
});

describe("clearedEntryIds", () => {
	test("marks this week's cleared missions from real contracts", () => {
		const base = getPortalSnapshot(new Date());
		const missions = base.playlists.find(
			(state) => state.playlist.id === "missions"
		);
		const first = missions?.current.entries[0];
		expect(first).toBeDefined();
		if (!(first && missions)) {
			return;
		}
		const snapshot = {
			missionContracts: base.missionContracts.map((item) =>
				item.statKey === "missionsCompleted" && item.mission === first.popfile
					? { ...item, progress: item.goal }
					: item
			),
		};
		// An Attack on Teufort route has no clear contract of its own.
		const ids = clearedEntryIds(missions.current.entries, snapshot);
		if (first.aotRouteId) {
			expect(ids.has(first.id)).toBe(false);
		} else {
			expect(ids.has(first.id)).toBe(true);
			expect(ids.size).toBeGreaterThanOrEqual(1);
		}
	});

	test("takes entry ids the party API reports, but never an Expedition", () => {
		const entries = [
			entry({ id: "missions:mvm_bigrock", popfile: "mvm_bigrock" }),
			entry({ id: "expeditions:mvm_decoy", mode: "expedition" }),
		];
		const ids = clearedEntryIds(entries, { missionContracts: [] }, [
			"missions:mvm_bigrock",
			"expeditions:mvm_decoy",
		]);
		expect([...ids]).toEqual(["missions:mvm_bigrock"]);
	});
});
