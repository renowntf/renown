import { describe, expect, test } from "bun:test";

import {
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_SEASON,
	getPlaylistNextMap,
	getPlaylistStates,
	getPortalSnapshot,
	isSeasonLineupOn,
	MAPS,
	MAX_SERVER_CONTRACTS,
	MVM_MISSIONS,
	SEASON_MAP_LINEUPS,
	seasonMapStatus,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	withSeasonCommunityMaps,
	workshopMissionContractId,
} from "../src/index";

const LAUNCH = new Date("2026-12-01T00:00:00.000Z");
const JUST_BEFORE = new Date(LAUNCH.getTime() - 1);
const SEASON_TWO = new Date("2027-02-03T12:00:00.000Z");
const DAY_MS = 86_400_000;

const SEASON_ONE_MAPS = [
	"mvm_coastrock_rc3",
	"mvm_waterfront_rc4",
	"mvm_meltdown_rc7",
	"mvm_area_52_rc4",
	"mvm_underworld_rc3",
	"mvm_spacepost_rc1b",
];
const SEASON_ONE_MISSIONS = WORKSHOP_MISSIONS.filter((mission) =>
	SEASON_ONE_MAPS.includes(mission.mapId)
);

/** The shape of the config saved in Mongo before the season: explicit stock lists. */
const PROD_STORED = {
	enabledMapIds: MAPS.map((map) => map.id),
	enabledMissionIds: MVM_MISSIONS.map((mission) => mission.popfile),
};

function catalogMapIds(
	date: Date,
	config?: Parameters<typeof getPortalSnapshot>[1]
) {
	return new Set(
		getPortalSnapshot(date, config).missionCatalog.map(
			(mission) => mission.mapId
		)
	);
}

describe("season lineups", () => {
	test("Season 1 brings the six maps, every id is in the Workshop catalog", () => {
		const catalog = new Set(WORKSHOP_MAPS.map((map) => map.id));
		for (const lineup of SEASON_MAP_LINEUPS) {
			for (const mapId of lineup.mapIds) {
				expect(catalog.has(mapId)).toBe(true);
			}
		}
		expect(
			SEASON_MAP_LINEUPS.find((lineup) => lineup.season === 1)?.mapIds
		).toEqual(SEASON_ONE_MAPS);
		expect(SEASON_ONE_MISSIONS.length).toBe(54);
		for (const mapId of SEASON_ONE_MAPS) {
			const ladder = new Set(
				SEASON_ONE_MISSIONS.filter((mission) => mission.mapId === mapId).map(
					(mission) => mission.difficulty
				)
			);
			expect(ladder.has("normal")).toBe(true);
			expect(ladder.has("expert")).toBe(true);
		}
	});

	test("off before 2026-12-01T00:00Z, on from that moment", () => {
		expect(DEFAULT_SEASON.startDate).toBe("2026-12-01");
		const before = catalogMapIds(JUST_BEFORE);
		const after = catalogMapIds(LAUNCH);
		for (const mapId of SEASON_ONE_MAPS) {
			expect(before.has(mapId)).toBe(false);
			expect(after.has(mapId)).toBe(true);
		}
		const missions = new Set(
			getPortalSnapshot(LAUNCH).missionCatalog.map((mission) => mission.popfile)
		);
		for (const mission of SEASON_ONE_MISSIONS) {
			expect(missions.has(mission.popfile)).toBe(true);
		}
		// The other Workshop maps wait for a later season.
		expect(after.has("mvm_giza_b7")).toBe(false);
	});

	test("the season number alone is not enough", () => {
		const [lineup] = SEASON_MAP_LINEUPS;
		if (!lineup) {
			throw new Error("No lineup");
		}
		const season = { number: 1, startDate: "2026-12-01" };
		expect(isSeasonLineupOn(lineup, season, JUST_BEFORE)).toBe(false);
		expect(isSeasonLineupOn(lineup, season, LAUNCH)).toBe(true);
		expect(
			isSeasonLineupOn(lineup, { number: 0, startDate: "2026-08-01" }, LAUNCH)
		).toBe(false);
	});

	test("later seasons keep the maps", () => {
		const resolved = getPortalSnapshot(SEASON_TWO);
		expect(resolved.season.number).toBeGreaterThan(1);
		const mapIds = catalogMapIds(SEASON_TWO);
		for (const mapId of SEASON_ONE_MAPS) {
			expect(mapIds.has(mapId)).toBe(true);
		}
		const manual = {
			season: {
				...DEFAULT_SEASON,
				mode: "manual" as const,
				number: 4,
				startDate: "2027-06-01",
			},
		};
		expect(
			catalogMapIds(new Date("2027-06-02T00:00:00.000Z"), manual).has(
				"mvm_meltdown_rc7"
			)
		).toBe(true);
	});

	test("the New mark and the arrival date", () => {
		const season = { number: 1, startDate: "2026-12-01" };
		expect(
			seasonMapStatus("mvm_coastrock_rc3", season, JUST_BEFORE)
		).toMatchObject({
			isNew: false,
			on: false,
			startsOn: "2026-12-01",
		});
		expect(seasonMapStatus("mvm_coastrock_rc3", season, LAUNCH)).toMatchObject({
			isNew: true,
			on: true,
			startsOn: null,
		});
		expect(
			seasonMapStatus(
				"mvm_coastrock_rc3",
				{ number: 2, startDate: "2027-01-16" },
				SEASON_TWO
			)
		).toMatchObject({ isNew: false, on: true });
		expect(seasonMapStatus("mvm_giza_b7", season, LAUNCH)).toBeUndefined();
		expect(seasonMapStatus("mvm_mannworks", season, LAUNCH)).toBeUndefined();
	});
});

describe("Admin and stored configs", () => {
	test("Admin switching a map or mission off wins", () => {
		const [offMission] = SEASON_ONE_MISSIONS.filter(
			(mission) => mission.mapId === "mvm_waterfront_rc4"
		);
		if (!offMission) {
			throw new Error("No Waterfront mission");
		}
		const config = {
			...PROD_STORED,
			disabledMapIds: ["mvm_coastrock_rc3"],
			disabledMissionIds: [offMission.popfile],
		};
		const snapshot = getPortalSnapshot(LAUNCH, config);
		const popfiles = new Set(
			snapshot.missionCatalog.map((mission) => mission.popfile)
		);
		expect(
			snapshot.missionCatalog.some((m) => m.mapId === "mvm_coastrock_rc3")
		).toBe(false);
		expect(popfiles.has(offMission.popfile)).toBe(false);
		expect(
			snapshot.missionCatalog.some((m) => m.mapId === "mvm_waterfront_rc4")
		).toBe(true);
		const contracts = new Set(
			snapshot.missionContracts.map((contract) => contract.id)
		);
		expect(contracts.has(workshopMissionContractId(offMission.popfile))).toBe(
			false
		);
		expect(contracts.has(workshopMissionContractId("mvm_coastrock_rc3"))).toBe(
			false
		);
	});

	test("a stored config with explicit lists from before the season gets the six", () => {
		for (const mapId of SEASON_ONE_MAPS) {
			expect(PROD_STORED.enabledMapIds).not.toContain(mapId);
		}
		const snapshot = getPortalSnapshot(LAUNCH, PROD_STORED);
		const popfiles = new Set(
			snapshot.missionCatalog.map((mission) => mission.popfile)
		);
		const contracts = new Set(
			snapshot.missionContracts.map((contract) => contract.id)
		);
		for (const mission of SEASON_ONE_MISSIONS) {
			expect(popfiles.has(mission.popfile)).toBe(true);
			expect(contracts.has(workshopMissionContractId(mission.popfile))).toBe(
				true
			);
		}
	});

	test("the merge is safe to run twice and changes nothing before the season", () => {
		const season = { number: 1, startDate: "2026-12-01" };
		expect(withSeasonCommunityMaps(PROD_STORED, season, JUST_BEFORE)).toBe(
			PROD_STORED
		);
		const once = withSeasonCommunityMaps(PROD_STORED, season, LAUNCH);
		expect(withSeasonCommunityMaps(once, season, LAUNCH)).toBe(once);
		expect(once.enabledMapIds.length).toBe(
			PROD_STORED.enabledMapIds.length + 6
		);
	});

	test("every mission brings its contract and the list fits a game server", () => {
		const contracts = getPortalSnapshot(LAUNCH).missionContracts;
		const ids = new Set(contracts.map((contract) => contract.id));
		for (const mission of SEASON_ONE_MISSIONS) {
			expect(ids.has(workshopMissionContractId(mission.popfile))).toBe(true);
		}
		expect(contracts.length).toBeLessThan(MAX_SERVER_CONTRACTS);
		expect(contracts.length).toBe(DEFAULT_ADMIN_CONFIG.contracts.length + 54);
	});
});

describe("rotation and playlists", () => {
	test("a rotation cycle runs a mission of each of the six, with the playlist rules", () => {
		const seen = new Set<string>();
		const byPopfile = new Map(
			WORKSHOP_MISSIONS.map((mission) => [mission.popfile, mission])
		);
		const stockByPopfile = new Map(
			MVM_MISSIONS.map((mission) => [mission.popfile, mission])
		);
		for (let day = 0; day < 46; day++) {
			const date = new Date(LAUNCH.getTime() + day * DAY_MS + 12 * 3_600_000);
			for (const state of getPlaylistStates(date, PROD_STORED)) {
				for (const entry of state.current.entries) {
					const workshop = byPopfile.get(entry.popfile ?? "");
					if (workshop) {
						seen.add(workshop.mapId);
						expect(entry.workshopId).not.toBeNull();
					}
					const mission = workshop ?? stockByPopfile.get(entry.popfile ?? "");
					if (state.playlist.id === "blitz" && mission) {
						expect(mission.waves).toBeGreaterThanOrEqual(4);
					}
					if (state.playlist.id === "elite" && mission) {
						expect(["advanced", "expert", "nightmare"]).toContain(
							mission.difficulty
						);
					}
				}
			}
		}
		for (const mapId of SEASON_ONE_MAPS) {
			expect(seen.has(mapId)).toBe(true);
		}
	});

	test("a game server asking for the next map gets the Workshop id", () => {
		const coastrock = WORKSHOP_MAPS.find(
			(map) => map.id === "mvm_coastrock_rc3"
		);
		const config = {
			enabledMapIds: [],
			enabledMissionIds: [],
			operation: {
				...DEFAULT_ADMIN_CONFIG.operation,
				rotationPool: "stock" as const,
			},
		};
		const next = getPlaylistNextMap("missions", LAUNCH, {}, config);
		const workshop = WORKSHOP_MAPS.find((map) => map.id === next.entry.mapId);
		expect(SEASON_ONE_MAPS).toContain(next.entry.mapId);
		expect(next.entry.workshopId).toBe(workshop?.workshopId ?? "missing");
		expect(coastrock?.workshopId).toBe("1231287299");
	});
});
