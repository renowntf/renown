import { beforeEach, describe, expect, test } from "bun:test";
import { ROBOT_BOUNTY_CONTRACTS } from "@renown/game-data";

import {
	database,
	downCollections,
	invalidatePortalBootstrap,
	makePayload,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { type TestSession } from "./test-helpers/route-app";

useRenownRoutes();

describe("Contract points and bonus objectives", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	const admin: TestSession = {
		user: { id: "admin-1", name: "Admin", role: "admin" },
	};
	// Example data only: a made-up contract worth 100 CP with one bonus
	// objective that counts three times.
	const contractRow = {
		cadence: "weekly",
		displayName: "Robot Wrangler",
		event: "player_death",
		id: "cp-robot-wrangler",
		map: "mvm_rottenburg",
		mode: "rift",
		points: 2,
		target: 100,
	};
	const objectiveRow = {
		cadence: "weekly",
		displayName: "Giant slayer",
		event: "player_death",
		filters: { giant: "1" },
		id: "cp-robot-wrangler-giant",
		map: "mvm_rottenburg",
		mode: "rift",
		parent: "cp-robot-wrangler",
		points: 10,
		target: 3,
	};

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		invalidatePortalBootstrap();
	});

	async function serverContracts() {
		const response = await request(
			"/api/renown/server-config?serverId=teufort-01",
			{ headers }
		);
		expect(response.status).toBe(200);
		return ((await response.json()) as { contracts: Record<string, unknown>[] })
			.contracts;
	}

	test("existing contracts reach the game server with no parent and 1 point", async () => {
		const contracts = await serverContracts();
		expect(contracts.length).toBeGreaterThan(0);
		// Robot bounties pay CP per robot and carry bonus objectives.
		const bountyIds = new Set(ROBOT_BOUNTY_CONTRACTS.map((row) => row.id));
		const configured = contracts.filter(
			(contract) => !bountyIds.has(String(contract.id))
		);
		expect(configured.length).toBeGreaterThan(0);
		for (const contract of configured) {
			expect(contract).toMatchObject({ parent: "", points: 1 });
		}
	});

	test("the game server gets parent and points of a contract and its objective", async () => {
		setSession(admin);
		const saved = await postJson("/api/renown/admin/config", {
			contracts: [contractRow, objectiveRow],
			version: null,
		});
		expect(saved.status).toBe(202);
		setSession(null);

		const contracts = await serverContracts();
		expect(
			contracts.find((contract) => contract.id === contractRow.id)
		).toMatchObject({ parent: "", points: 2, target: 100 });
		expect(
			contracts.find((contract) => contract.id === objectiveRow.id)
		).toMatchObject({ parent: contractRow.id, points: 10, target: 3 });
	});

	test("refuses an admin config with a broken objective", async () => {
		setSession(admin);
		const refused: [unknown[], string][] = [
			[
				[contractRow, { ...objectiveRow, parent: "cp-missing" }],
				"Contract cp-robot-wrangler-giant names an unknown parent cp-missing",
			],
			[
				[
					contractRow,
					objectiveRow,
					{ ...objectiveRow, id: "cp-nested", parent: objectiveRow.id },
				],
				"Contract cp-nested has a parent that is an objective itself",
			],
			[
				[contractRow, { ...objectiveRow, cadence: "daily" }],
				"Contract cp-robot-wrangler-giant must have the cadence and mode of its parent",
			],
			[
				[contractRow, { ...objectiveRow, points: 0 }],
				"Contract cp-robot-wrangler-giant points must be a whole number from 1 to 1000",
			],
			[
				[{ ...contractRow, points: 1001 }],
				"Contract cp-robot-wrangler points must be a whole number from 1 to 1000",
			],
			[
				[{ ...contractRow, points: "2" }],
				"contracts.0.points is not right. Invalid input: expected number, received string.",
			],
		];
		for (const [contracts, error] of refused) {
			const response = await postJson("/api/renown/admin/config", {
				contracts,
			});
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({ error });
		}

		const mastery = {
			...objectiveRow,
			bonusXp: 0,
			className: "Heavy",
			masteryLevel: 1,
			season: "season-0",
			weaponName: "Minigun",
		};
		const paid = await postJson("/api/renown/admin/config", {
			masteryContracts: [
				{ ...mastery, id: contractRow.id, parent: undefined },
				{ ...mastery, bonusXp: 50 },
			],
		});
		expect(paid.status).toBe(400);
		expect(await paid.json()).toEqual({
			error:
				"Contract cp-robot-wrangler-giant is an objective and pays no reward",
		});
		expect(database.documents("renown_game_config")).toHaveLength(0);
	});

	test("sync accepts objective progress up to the objective's own goal", async () => {
		setSession(admin);
		const saved = await postJson("/api/renown/admin/config", {
			contracts: [contractRow, objectiveRow],
			version: null,
		});
		expect(saved.status).toBe(202);
		setSession(null);

		const accepted = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [
					{ completed: false, id: contractRow.id, progress: 26 },
					{ completed: false, id: objectiveRow.id, progress: 2 },
				],
			}),
			headers
		);
		expect(accepted.status).toBe(202);
		expect(await accepted.json()).toMatchObject({
			accepted: true,
			contracts: 2,
		});

		const over = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [{ completed: true, id: objectiveRow.id, progress: 4 }],
				sequence: 2,
			}),
			headers
		);
		expect(over.status).toBe(400);
		expect(await over.json()).toEqual({
			error: "Contract progress exceeds its goal",
		});
	});
});
