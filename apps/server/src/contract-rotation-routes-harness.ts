import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setSystemTime,
} from "bun:test";
import type {
	ContractRerollAnswer,
	ContractRotationAnswer,
	ContractTrackAnswer,
} from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_ORIGIN,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";
import { startingXp } from "./test-helpers/sync-payload";

// The app as the contract rotation route tests (contract-rotation-routes,
// contract-rotation-sync-routes, contract-rotation-reroll-routes) load it, on
// Monday 2026-11-30, the day before the week turns. Example data only: the
// mercs, servers and dates are made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = TEST_SYNC_TOKEN;
export const ORIGIN = TEST_ORIGIN;
const testEnv = createTestEnv({
	STEAM_API_KEY: undefined as string | undefined,
});

function mockModules(): void {
	mockRouteModules({
		collection: (name) => database.collection(name),
		env: testEnv,
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const { countRotationSync } = await import("./contract-rotation-store");
export const { request } = createRequests(app);

export const merc = {
	id: "rotation-merc-1",
	name: "Example Merc",
	steamId: "76561198000044001",
};
export const EMAIL_ONLY = { id: "rotation-email-only", name: "Example Email" };

export const DAY = 86_400_000;
// 2026-11-30 is a Monday; the week turns on Tuesday 2026-12-01.
export const MONDAY_NOON = Date.parse("2026-11-30T12:00:00.000Z");
export const MONDAY_LATE = Date.parse("2026-11-30T23:59:00.000Z");
export const TUESDAY_START = Date.parse("2026-12-01T00:00:00.000Z");
export let clock = MONDAY_NOON;
const sequences = new Map<string, number>();

export function setClock(ms: number) {
	clock = ms;
	setSystemTime(new Date(ms));
}

/** Signs a test user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

/**
 * Each contract rotation test file calls this once: mocks, then a fresh
 * database with the merc's Steam account at Monday noon before each test.
 */
export function useContractRotationRoutes(): void {
	beforeAll(mockModules);
	beforeEach(() => {
		database.clear();
		authSession = null;
		sequences.clear();
		setClock(MONDAY_NOON);
		database.seed("account", [
			{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
		]);
	});
	afterAll(() => {
		setSystemTime();
	});
}

export async function rotation(): Promise<ContractRotationAnswer> {
	const response = await request("/api/renown/contracts/rotation");
	expect(response.status).toBe(200);
	return (await response.json()) as ContractRotationAnswer;
}

export async function reroll(
	contractId: unknown,
	origin = ORIGIN
): Promise<{
	body: ContractRerollAnswer & { error?: string };
	status: number;
}> {
	const response = await request("/api/renown/contracts/reroll", {
		body: JSON.stringify({ contractId }),
		headers: { "content-type": "application/json", origin },
		method: "POST",
	});
	return {
		body: (await response.json()) as ContractRerollAnswer & { error?: string },
		status: response.status,
	};
}

export async function track(
	contractId: unknown,
	tracked: unknown = true,
	origin = ORIGIN
): Promise<{
	body: ContractTrackAnswer & { error?: string };
	status: number;
}> {
	const response = await request("/api/renown/contracts/track", {
		body: JSON.stringify({ contractId, tracked }),
		headers: { "content-type": "application/json", origin },
		method: "POST",
	});
	return {
		body: (await response.json()) as ContractTrackAnswer & { error?: string },
		status: response.status,
	};
}

interface SyncPayout {
	bars?: number;
	id: string;
	kind?: string;
	period?: string;
	title: string;
	xp: number;
}

export interface SyncAnswer {
	contractXp: SyncPayout[];
	error?: string;
	rotation: {
		daily: {
			contracts: {
				done: boolean;
				goal: number;
				id: string;
				progress: number;
				tracked: boolean;
			}[];
			resetsAt: number;
		};
		weekly: {
			contracts: {
				done: boolean;
				goal: number;
				id: string;
				progress: number;
				tracked: boolean;
			}[];
			resetsAt: number;
			star: { bars: number; done: boolean; xp: number };
		};
	} | null;
}

export interface SyncOptions {
	map?: string;
	missionId?: string;
	/** Send this sequence again instead of the next one. */
	sequence?: number;
	serverId?: string;
	stats: Record<string, number>;
}

export async function sync(
	options: SyncOptions
): Promise<{ body: SyncAnswer; status: number }> {
	const serverId = options.serverId ?? "teufort-01";
	const sequence = options.sequence ?? (sequences.get(serverId) ?? 0) + 1;
	sequences.set(serverId, Math.max(sequence, sequences.get(serverId) ?? 0));
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: options.map ?? "mvm_decoy",
			mode: "rift",
			...(options.missionId
				? {
						run: {
							completed: false,
							ducksEarned: 0,
							durationSeconds: 300,
							missionId: options.missionId,
							runId: "rotation-run-1",
							stars: 0,
							wave: 1,
							waveStars: [],
						},
					}
				: {}),
			sequence,
			serverId,
			stats: options.stats,
			steamId: merc.steamId,
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	return {
		body: (await response.json()) as SyncAnswer,
		status: response.status,
	};
}

export async function accepted(options: SyncOptions): Promise<SyncAnswer> {
	const answer = await sync(options);
	expect(answer.body.error).toBeUndefined();
	expect(answer.status).toBe(202);
	return answer.body;
}
