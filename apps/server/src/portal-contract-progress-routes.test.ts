import { beforeEach, describe, expect, test } from "bun:test";
import {
	type AdminContractDefinition,
	contractWeekNumbers,
	DEFAULT_ADMIN_CONFIG,
	ROBOT_BOUNTY_CONTRACTS,
} from "@renown/game-data";

import {
	database,
	defaultPayload,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Contract progress on GET /api/renown/portal and GET /api/renown/bootstrap is
// the caller's own and nothing else: a new account sees 0 on every contract,
// a visitor and the shared bootstrap get no progress field at all, even when
// the stored Admin config carries progress numbers.

useRenownRoutes();

interface Contract {
	id: string;
	progress?: number;
}
interface Rotation {
	contract: Contract;
}
interface Week {
	mission: Contract;
	rift: Contract;
}
interface ContractSnapshot {
	bountyProgress?: Record<string, number>;
	dailyExpeditions: Rotation[];
	dailyMission: Rotation;
	mapContracts: Contract[];
	masteryContracts: Contract[];
	missionContracts: Contract[];
	seasonContracts: Contract[];
	today: Rotation;
	week: Week;
	weeklyMissions: Week[];
}

/** Every contract of every list a portal snapshot serves. */
function everyContract(snapshot: ContractSnapshot): Contract[] {
	return [
		...snapshot.mapContracts,
		...snapshot.masteryContracts,
		...snapshot.missionContracts,
		...snapshot.seasonContracts,
		...[
			snapshot.dailyMission,
			snapshot.today,
			...snapshot.dailyExpeditions,
		].map((rotation) => rotation.contract),
		...[snapshot.week, ...snapshot.weeklyMissions].flatMap((rotation) => [
			rotation.mission,
			rotation.rift,
		]),
	];
}

function counted(snapshot: ContractSnapshot): Contract[] {
	return everyContract(snapshot).filter((contract) => contract.progress !== 0);
}

/** Contracts that carry a progress field at all, whatever its value. */
function withProgressField(snapshot: ContractSnapshot): Contract[] {
	return everyContract(snapshot).filter((contract) => "progress" in contract);
}

/** Contracts whose progress is anything but a count of 0. */
function notZero(snapshot: ContractSnapshot): Contract[] {
	return everyContract(snapshot).filter(
		(contract) => typeof contract.progress !== "number" || contract.progress > 0
	);
}

/** A stored config whose every contract carries a progress number. */
function withStoredProgress(
	contracts: readonly AdminContractDefinition[]
): AdminContractDefinition[] {
	return contracts.map((contract) => ({ ...contract, progress: 105 }));
}

async function portal(): Promise<{
	cacheControl: string | null;
	snapshot: ContractSnapshot;
	vary: string | null;
}> {
	const response = await request("/api/renown/portal");
	expect(response.status).toBe(200);
	return {
		cacheControl: response.headers.get("cache-control"),
		snapshot: (await response.json()) as ContractSnapshot,
		vary: response.headers.get("vary"),
	};
}

async function bootstrap(): Promise<ContractSnapshot> {
	const response = await request("/api/renown/bootstrap");
	expect(response.status).toBe(200);
	return ((await response.json()) as { snapshot: ContractSnapshot }).snapshot;
}

describe("Contract progress on the portal", () => {
	beforeEach(() => {
		resetRouteInvariants();
		database.seed("renown_game_config", [
			{
				...DEFAULT_ADMIN_CONFIG,
				_id: "current",
				contracts: withStoredProgress(DEFAULT_ADMIN_CONFIG.contracts),
				masteryContracts: withStoredProgress(
					DEFAULT_ADMIN_CONFIG.masteryContracts
				),
				seasonContracts: withStoredProgress(
					DEFAULT_ADMIN_CONFIG.seasonContracts
				),
			},
		]);
	});

	test("signed out, no contract on the portal or the bootstrap has a progress field", async () => {
		const answer = await portal();
		expect(everyContract(answer.snapshot).length).toBeGreaterThan(0);
		expect(
			answer.snapshot.seasonContracts.map((contract) => contract.id)
		).toContain("season-kill-feed");
		expect(withProgressField(answer.snapshot)).toEqual([]);
		expect(answer.cacheControl).toContain("public");

		const shared = await bootstrap();
		expect(everyContract(shared).length).toBeGreaterThan(0);
		expect(withProgressField(shared)).toEqual([]);
	});

	test("a fresh account has progress 0 on every contract, never above", async () => {
		database.seed("account", [
			{
				accountId: defaultPayload.steamId,
				providerId: "steam",
				userId: "merc-new",
			},
		]);
		setSession({ user: { id: "merc-new", name: "New merc" } });

		const answer = await portal();
		expect(everyContract(answer.snapshot).length).toBeGreaterThan(0);
		expect(notZero(answer.snapshot)).toEqual([]);
		expect(answer.cacheControl).toBe("private, no-store");
		expect(answer.vary).toContain("Cookie");

		expect(withProgressField(await bootstrap())).toEqual([]);
	});

	test("an account with no Steam link has progress 0 on every contract", async () => {
		setSession({ user: { id: "merc-unlinked", name: "Unlinked merc" } });
		expect(notZero((await portal()).snapshot)).toEqual([]);
	});

	test("a merc sees only the counts their game server reported", async () => {
		database.seed("account", [
			{
				accountId: defaultPayload.steamId,
				providerId: "steam",
				userId: "merc-1",
			},
		]);
		const sync = await postJson("/api/renown/server-sync", makePayload(), {
			authorization: `Bearer ${syncToken}`,
		});
		expect(sync.status).toBe(202);
		setSession({ user: { id: "merc-1", name: "Real merc" } });

		const answer = await portal();
		// The harness payload reports season-kill-feed at 42 and nothing else.
		expect(counted(answer.snapshot)).toEqual([
			expect.objectContaining({ id: "season-kill-feed", progress: 42 }),
		]);
		expect(answer.cacheControl).toBe("private, no-store");
		expect(answer.vary).toContain("Cookie");

		// The shared bootstrap holds no player's numbers.
		expect(withProgressField(await bootstrap())).toEqual([]);
	});

	test("last week's count is gone once the week is over", async () => {
		const weekly = DEFAULT_ADMIN_CONFIG.contracts.find(
			(contract) => contract.cadence === "weekly" && contract.mission
		);
		if (!weekly?.id) {
			throw new Error("No weekly mission contract to test with");
		}
		const { id } = weekly;
		database.seed("account", [
			{
				accountId: defaultPayload.steamId,
				providerId: "steam",
				userId: "merc-weekly",
			},
		]);
		setSession({ user: { id: "merc-weekly", name: "Weekly merc" } });
		const week = contractWeekNumbers(Date.now()).current;
		const shown = async (period: number) => {
			database.seed("renown_server_progress", [
				{
					contracts: [{ completed: true, id, period, progress: 1 }],
					serverId: "example-01",
					steamId: defaultPayload.steamId,
				},
			]);
			return counted((await portal()).snapshot).map((contract) => contract.id);
		};
		expect(await shown(week)).toContain(id);
		expect(await shown(week - 1)).toEqual([]);
	});

	test("a merc sees their robot bounty counts, a visitor none", async () => {
		const bounty = ROBOT_BOUNTY_CONTRACTS.find((row) => !row.parent);
		const bonus = ROBOT_BOUNTY_CONTRACTS.find(
			(row) => row.parent === bounty?.id
		);
		if (!(bounty?.id && bonus?.id)) {
			throw new Error("No robot bounty to test with");
		}
		database.seed("account", [
			{
				accountId: defaultPayload.steamId,
				providerId: "steam",
				userId: "merc-hunter",
			},
		]);
		const sync = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [
					{ completed: false, id: bounty.id, progress: 40 },
					{ completed: false, id: bonus.id, progress: 1 },
				],
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(sync.status).toBe(202);

		const visitor = await portal();
		expect("bountyProgress" in visitor.snapshot).toBe(false);
		expect("bountyProgress" in (await bootstrap())).toBe(false);

		setSession({ user: { id: "merc-hunter", name: "Bounty merc" } });
		const answer = await portal();
		expect(answer.snapshot.bountyProgress).toEqual({
			[bonus.id]: 1,
			[bounty.id]: 40,
		});
		// Bounties stay off the contract lists.
		expect(counted(answer.snapshot)).toEqual([]);
	});
});
