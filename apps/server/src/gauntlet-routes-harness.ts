import { afterAll, beforeEach, expect, setSystemTime } from "bun:test";
import type { GauntletPickRoundAnswer } from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";

// The Gauntlet route tests' shared setup: the app on a fake database, the
// mercs, and the game server's pick round. Used by gauntlet-picks-routes.test.ts
// and gauntlet-routes.test.ts.
// Example data only: the mercs, servers and runs below are made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;

function mockModules(): void {
	mockRouteModules({
		collection: (name) => database.collection(name),
		env: createTestEnv(),
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const { request } = createRequests(app);

export const START = Date.parse("2026-12-02T12:00:00.000Z");
export const ada = {
	id: "pick-merc-1",
	name: "Example Soldier",
	steamId: "76561198000020001",
};
export const ben = {
	id: "pick-merc-2",
	name: "Example Medic",
	steamId: "76561198000020002",
};
export const cal = { id: "pick-merc-3", name: "Example Email Merc" };

/** Signs a merc in, or out with null. */
export function as(user: { id: string; name: string } | null): void {
	authSession = user ? { user: { id: user.id, name: user.name } } : null;
}

/** A JSON request; `server` sends the game servers' sync token. */
export function json(
	method: string,
	body: unknown,
	server = false
): RequestInit {
	return {
		body: JSON.stringify(body),
		headers: {
			"content-type": "application/json",
			...(server ? { authorization: `Bearer ${TEST_SYNC_TOKEN}` } : {}),
		},
		method,
	};
}

export const SERVER = {
	headers: { authorization: `Bearer ${TEST_SYNC_TOKEN}` },
};

export function roundRequest(extra: Record<string, unknown> = {}) {
	return {
		map: "mvm_decoy",
		mercs: [
			{
				build: { quick_hands: 1 },
				classId: "soldier",
				name: ada.name,
				offers: ["steady_aim", "rapid_fire", "phoenix"],
				steamId: ada.steamId,
			},
			{
				classId: "medic",
				name: ben.name,
				offers: ["thick_skin", "overheal", "glass_cannon"],
				steamId: ben.steamId,
			},
		],
		round: 2,
		runId: "srv1-run42",
		serverId: "teufort-01",
		wave: 5,
		...extra,
	};
}

export async function openRound(
	extra: Record<string, unknown> = {}
): Promise<GauntletPickRoundAnswer> {
	const response = await request(
		"/api/renown/server-picks",
		json("POST", roundRequest(extra), true)
	);
	expect(response.status).toBe(201);
	return (await response.json()) as GauntletPickRoundAnswer;
}

export async function myPick(): Promise<Response> {
	return request("/api/renown/pick");
}

/** Points the app at this file's database and session, and resets both before each test. */
export function useGauntletRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		as(null);
		setSystemTime(new Date(START));
		database.seed("account", [
			{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
			{ accountId: ben.steamId, providerId: "steam", userId: ben.id },
		]);
	});

	afterAll(() => {
		setSystemTime();
	});
}
