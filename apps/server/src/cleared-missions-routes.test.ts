import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { PortalSnapshot } from "@renown/game-data";

import {
	database,
	defaultPayload,
	downCollections,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// The site's map stamps and lobby backgrounds once read only the clear
// contracts, which start over each season, so a new season emptied them. The
// portal sends the missions a merc ever cleared (cleared-missions.ts).

useRenownRoutes();

const { steamId } = defaultPayload;
const MERC = { id: "merc-1", name: "Example Merc" };
const DECOY = "mission-mvm-decoy-complete";
const BIGROCK = "mission-mvm-bigrock-complete";

/** One game server's report of a clear contract. */
async function report(id: string, completed: boolean, serverId: string) {
	const response = await postJson(
		"/api/renown/server-sync",
		makePayload({
			contracts: [{ completed, id, progress: completed ? 1 : 0 }],
			serverId,
		}),
		{ authorization: `Bearer ${syncToken}` }
	);
	expect(response.status).toBe(202);
}

function seedRun(missionId: string, completed: boolean, owner = steamId) {
	database.seed("renown_run_sessions", [
		{
			_id: `example-${owner}-${missionId}`,
			completed,
			missionId,
			runId: `example-${missionId}`,
			steamId: owner,
			syncedAt: new Date(),
		},
	]);
}

async function portal(): Promise<PortalSnapshot> {
	const response = await request("/api/renown/portal");
	expect(response.status).toBe(200);
	return (await response.json()) as PortalSnapshot;
}

describe("Cleared missions in the portal answer", () => {
	beforeEach(() => {
		resetRouteInvariants();
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: MERC.id },
		]);
		setSession({ user: MERC });
	});
	afterAll(resetRouteInvariants);

	test("a finished run counts after its contract started over", async () => {
		seedRun("mvm_decoy", true);
		await report(DECOY, false, "teufort-01");
		const answer = await portal();
		expect(answer.clearedMissions).toEqual(["mvm_decoy"]);
		// The contract itself keeps its season.
		expect(
			answer.missionContracts.find(({ id }) => id === DECOY)?.progress
		).toBe(0);
	});

	test("a finished clear contract on any game server counts too", async () => {
		seedRun("mvm_decoy", true);
		await report(BIGROCK, true, "expeditions-01");
		await report(DECOY, false, "teufort-01");
		expect([...((await portal()).clearedMissions ?? [])].sort()).toEqual([
			"mvm_bigrock",
			"mvm_decoy",
		]);
	});

	test("a lost run and another merc's run do not count", async () => {
		seedRun("mvm_decoy", false);
		seedRun("mvm_bigrock", true, "76561198000000001");
		expect((await portal()).clearedMissions).toEqual([]);
	});

	test("a visitor gets no list", async () => {
		seedRun("mvm_decoy", true);
		setSession(null);
		expect("clearedMissions" in (await portal())).toBe(false);
	});

	test("the portal still answers while the runs cannot be read", async () => {
		await report(DECOY, true, "teufort-01");
		downCollections.add("renown_run_sessions");
		const answer = await portal();
		expect("clearedMissions" in answer).toBe(false);
		expect(
			answer.missionContracts.find(({ id }) => id === DECOY)?.progress
		).toBe(1);
	});
});
