import { describe, expect, test } from "bun:test";
import {
	DEFAULT_ADMIN_CONFIG,
	MAPS,
	MAX_SERVER_CONTRACTS,
	MVM_MISSIONS,
	SEASON_MAP_LINEUPS,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	workshopMissionContractId,
} from "@renown/game-data";

// The route harness of the surge tests: fake Mongo, mocked auth, set clock.
import {
	database,
	json,
	request,
	setClock,
	signIn,
	syncToken,
	useSurgeRoutes,
} from "./surges-routes-harness";

useSurgeRoutes();

const LAUNCH = Date.parse("2026-12-01T00:00:00.000Z");
const DAY = 86_400_000;
const SIX =
	SEASON_MAP_LINEUPS.find((lineup) => lineup.season === 1)?.mapIds ?? [];
const SIX_MISSIONS = WORKSHOP_MISSIONS.filter((mission) =>
	SIX.includes(mission.mapId)
);

/** The config saved in Mongo before Season 1: explicit stock lists, no disabled lists. */
function seedProdConfig(extra: Record<string, unknown> = {}): void {
	database.seed("renown_game_config", [
		{
			_id: "current",
			enabledMapIds: MAPS.map((map) => map.id),
			enabledMissionIds: MVM_MISSIONS.map((mission) => mission.popfile),
			...extra,
		},
	]);
}

async function serverContractIds(): Promise<string[]> {
	const answer = (await (
		await request("/api/renown/server-config?serverId=teufort-01", {
			headers: { authorization: `Bearer ${syncToken}` },
		})
	).json()) as { contracts: { id: string }[] };
	return answer.contracts.map((contract) => contract.id);
}

async function catalogMapIds(): Promise<Set<string>> {
	// The portal answers the snapshot itself.
	const answer = (await (await request("/api/renown/portal")).json()) as {
		missionCatalog: { mapId: string }[];
	};
	return new Set(answer.missionCatalog.map((mission) => mission.mapId));
}

describe("Season 1 community maps on the API", () => {
	test("a stored config from before the season gets the six at 2026-12-01T00:00Z", async () => {
		expect(SIX).toHaveLength(6);
		seedProdConfig();
		setClock(LAUNCH - 1);
		const before = await serverContractIds();
		const beforeMaps = await catalogMapIds();
		for (const mission of SIX_MISSIONS) {
			expect(before).not.toContain(workshopMissionContractId(mission.popfile));
		}
		for (const mapId of SIX) {
			expect(beforeMaps.has(mapId)).toBe(false);
		}

		setClock(LAUNCH);
		const after = await serverContractIds();
		const afterMaps = await catalogMapIds();
		for (const mission of SIX_MISSIONS) {
			expect(after).toContain(workshopMissionContractId(mission.popfile));
		}
		for (const mapId of SIX) {
			expect(afterMaps.has(mapId)).toBe(true);
		}
		expect(after.length).toBeLessThanOrEqual(MAX_SERVER_CONTRACTS);
		expect(new Set(after).size).toBe(after.length);
	});

	test("a later season keeps them", async () => {
		seedProdConfig();
		setClock(Date.parse("2027-03-03T00:00:00.000Z"));
		const maps = await catalogMapIds();
		for (const mapId of SIX) {
			expect(maps.has(mapId)).toBe(true);
		}
	});

	test("Admin switching a map or mission off wins", async () => {
		const [offMission] = SIX_MISSIONS.filter(
			(mission) => mission.mapId === "mvm_meltdown_rc7"
		);
		if (!offMission) {
			throw new Error("No Meltdown mission");
		}
		seedProdConfig({
			disabledMapIds: ["mvm_coastrock_rc3"],
			disabledMissionIds: [offMission.popfile],
		});
		setClock(LAUNCH + DAY);
		const contracts = await serverContractIds();
		for (const mission of SIX_MISSIONS) {
			const on =
				mission.mapId !== "mvm_coastrock_rc3" && mission !== offMission;
			expect(
				contracts.includes(workshopMissionContractId(mission.popfile))
			).toBe(on);
		}
		expect((await catalogMapIds()).has("mvm_coastrock_rc3")).toBe(false);
	});

	test("Admin saves and reads the disabled lists", async () => {
		setClock(LAUNCH + DAY);
		signIn("admin");
		const saved = await json("/api/renown/admin/config", "POST", {
			...DEFAULT_ADMIN_CONFIG,
			disabledMapIds: ["mvm_spacepost_rc1b"],
			disabledMissionIds: ["mvm_area_52_rc4_expert1"],
			version: null,
		});
		expect(saved.status).toBe(202);
		const config = (await (
			await request("/api/renown/admin/config")
		).json()) as {
			disabledMapIds: string[];
			disabledMissionIds: string[];
			enabledMapIds: string[];
			enabledMissionIds: string[];
		};
		expect(config.disabledMapIds).toEqual(["mvm_spacepost_rc1b"]);
		expect(config.disabledMissionIds).toEqual(["mvm_area_52_rc4_expert1"]);
		expect(config.enabledMapIds).toContain("mvm_area_52_rc4");
		expect(config.enabledMapIds).not.toContain("mvm_spacepost_rc1b");
		expect(config.enabledMissionIds).not.toContain("mvm_area_52_rc4_expert1");
	});

	test("game servers on a playlist load the six by their Workshop id", async () => {
		seedProdConfig();
		const workshopIds = new Map(
			WORKSHOP_MAPS.map((map) => [map.id, map.workshopId])
		);
		const seen = new Set<string>();
		for (let day = 0; day < 46; day++) {
			setClock(LAUNCH + day * DAY + 12 * 3_600_000);
			for (const playlistId of ["missions", "blitz", "elite"]) {
				const answer = (await (
					await request(
						`/api/renown/playlists/${playlistId}/server?map=mvm_decoy`
					)
				).json()) as { next: { mapId: string; workshopId: string | null } };
				if (SIX.includes(answer.next.mapId)) {
					seen.add(answer.next.mapId);
					expect(answer.next.workshopId).toBe(
						workshopIds.get(answer.next.mapId) ?? ""
					);
				}
			}
		}
		expect([...seen].sort()).toEqual([...SIX].sort());
	});
});
