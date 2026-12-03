import { afterAll, beforeEach, expect, setSystemTime } from "bun:test";
import type { RobotReportAnswer, RobotReportEntry } from "@renown/game-data";

import {
	failingUpdatesWhile,
	refusingDuplicateIds,
} from "./test-helpers/collection-faults";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";

// Example data only: the mercs, servers, batches and counts below are made up.

export const database = createFakeMongoClient();
export let authSession: TestSession | null = null;

export function setAuthSession(value: typeof authSession): void {
	authSession = value;
}
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
export const syncToken = TEST_SYNC_TOKEN;

/** When set, every catalog write fails, as when the database goes away. */
export let catalogDown = false;

export function setCatalogDown(value: typeof catalogDown): void {
	catalogDown = value;
}

const testEnv = createTestEnv();

function mockModules(): void {
	mockRouteModules({
		collection: (name) => {
			if (name === "renown_robot_batches") {
				return refusingDuplicateIds(database.collection(name));
			}
			if (name === "renown_robots") {
				return failingUpdatesWhile(
					database.collection(name),
					() => catalogDown
				);
			}
			return database.collection(name);
		},
		env: testEnv,
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const { getJson, request } = createRequests(app);

export const START = Date.parse("2026-11-20T12:00:00.000Z");
/** The API's clock, moved a minute on for every report. */
export let clock = START;
let batchCounter = 0;

export const ada = {
	id: "robot-merc-1",
	name: "Example Collector",
	steamId: "76561198000003001",
};
export const ben = {
	id: "robot-merc-2",
	name: "Example Bystander",
	steamId: "76561198000003002",
};

export function robot(
	name: string,
	id: string,
	fields: Partial<RobotReportEntry> = {}
): RobotReportEntry {
	return {
		boss: false,
		class: "soldier",
		destroyed: 0,
		giant: false,
		icon: "soldier",
		id,
		name,
		seen: 1,
		...fields,
	};
}

export const rapidFire = robot(
	"Giant Rapid Fire Soldier",
	"giant-rapid-fire-soldier",
	{
		giant: true,
		icon: "soldier_spammer",
		seen: 2,
	}
);
export const champ = robot("Heavyweight Champ", "heavyweight-champ", {
	class: "heavy",
	destroyed: 3,
	icon: "heavy_champ",
	seen: 4,
});

export function reportBody(
	robots: unknown[],
	fields: Record<string, unknown> = {}
): Record<string, unknown> {
	batchCounter += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		batch: `batch-${batchCounter}`,
		map: "mvm_decoy",
		missionId: "mvm_decoy",
		robots,
		serverId: "teufort-01",
		steamId: ada.steamId,
		syncedAt: new Date(clock).toISOString(),
		...fields,
	};
}

export async function postReport(
	body: unknown,
	token: string | null = syncToken
): Promise<{
	data: RobotReportAnswer & { error?: string };
	response: Response;
	status: number;
}> {
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	if (token) {
		headers.authorization = `Bearer ${token}`;
	}
	const response = await request("/api/renown/server-robots", {
		body: JSON.stringify(body),
		headers,
		method: "POST",
	});
	return {
		data: (await response.json()) as never,
		response,
		status: response.status,
	};
}

/** Sends a report that must be counted. */
export async function report(
	robots: RobotReportEntry[],
	fields: Record<string, unknown> = {}
): Promise<RobotReportAnswer> {
	const answer = await postReport(reportBody(robots, fields));
	expect(answer.data.error).toBeUndefined();
	expect(answer.status).toBe(202);
	return answer.data;
}

export function logRow(steamId: string, robotId: string) {
	return database
		.documents("renown_robot_log")
		.find((doc) => doc._id === `${steamId}:${robotId}`);
}

export function useRobotsRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		authSession = null;
		catalogDown = false;
		batchCounter = 0;
		clock = START;
		setSystemTime(new Date(clock));
		database.seed("account", [
			{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
			{ accountId: ben.steamId, providerId: "steam", userId: ben.id },
		]);
	});

	afterAll(() => {
		setSystemTime();
	});
}
