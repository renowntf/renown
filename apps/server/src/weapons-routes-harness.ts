import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setSystemTime,
} from "bun:test";
import type { WeaponStrike } from "@renown/game-data";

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

// The app as the weapon mastery route tests (weapons-routes,
// weapons-ranks-routes, weapons-read-routes) load it, with a clock moved a
// minute on for every report. Example data only: the mercs, servers,
// reports and counts below are made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
export const syncToken = TEST_SYNC_TOKEN;
const testEnv = createTestEnv();

/** When set, every write to the mercs' totals fails, as in an outage; with a
 * Steam ID only the writes to that merc's. */
let totalsDown: boolean | string = false;

// The weapon reports keep MongoDB's unique _id; the mercs' totals fail
// while totalsDown is set.
function reports() {
	return refusingDuplicateIds(database.collection("renown_weapon_reports"));
}

function totals() {
	return failingUpdatesWhile(
		database.collection("renown_weapon_mastery"),
		(filter) => totalsDown === true || filter._id === totalsDown
	);
}

function mockModules(): void {
	mockRouteModules({
		collection: (name) => {
			if (name === "renown_weapon_reports") {
				return reports();
			}
			if (name === "renown_weapon_mastery") {
				return totals();
			}
			return database.collection(name);
		},
		env: testEnv,
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const { request } = createRequests(app);

const START = Date.parse("2026-11-20T12:00:00.000Z");
let clock = START;
let reportCounter = 0;

export const ada = {
	id: "weapon-merc-1",
	name: "Example Soldier",
	steamId: "76561198000007001",
};
export const ben = {
	id: "weapon-merc-2",
	name: "Example Pyro",
	steamId: "76561198000007002",
};
/** Signed in, but no Steam account linked. */
export const cy = { id: "weapon-merc-3", name: "Example Newcomer" };

// Definition indexes from TF2's schema.
export const ROCKET_LAUNCHER = 18;
export const FESTIVE_ROCKET_LAUNCHER = 658;
export const DIRECT_HIT = 127;
export const BLACK_BOX = 228;
export const NOT_A_WEAPON = 30_000;

export interface WeaponEntry {
	defindex: number;
	[counter: string]: unknown;
}

export interface ReportAnswer {
	error?: string;
	news: { steamId: string; strikes: WeaponStrike[] }[];
	ok: boolean;
}

/** Signs a test user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

/** Makes every write to the mercs' totals fail, or only those to one merc's,
 * or lets them work again. */
export function setTotalsDown(down: boolean | string): void {
	totalsDown = down;
}

export function reportBody(
	players: { steamId: string; weapons: WeaponEntry[] }[],
	fields: Record<string, unknown> = {}
): Record<string, unknown> {
	reportCounter += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		players,
		reportId: `report-${reportCounter}`,
		serverId: "teufort-01",
		...fields,
	};
}

/** One merc's part of a report. */
export function merc(steamId: string, ...weapons: WeaponEntry[]) {
	return { steamId, weapons };
}

export async function postReport(
	body: unknown,
	token: string | null = syncToken
): Promise<{ data: ReportAnswer; response: Response; status: number }> {
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	if (token) {
		headers.authorization = `Bearer ${token}`;
	}
	const response = await request("/api/renown/server-weapons", {
		body: typeof body === "string" ? body : JSON.stringify(body),
		headers,
		method: "POST",
	});
	return {
		data: (await response.json()) as ReportAnswer,
		response,
		status: response.status,
	};
}

/** Sends a report that must be counted, and answers its news. */
export async function report(
	players: { steamId: string; weapons: WeaponEntry[] }[],
	fields: Record<string, unknown> = {}
): Promise<ReportAnswer["news"]> {
	const answer = await postReport(reportBody(players, fields));
	expect(answer.data.error).toBeUndefined();
	expect(answer.status).toBe(200);
	expect(answer.data.ok).toBe(true);
	return answer.data.news;
}

/** The keys of the strikes a merc got in an answer. */
export function keysFor(news: ReportAnswer["news"], steamId: string): string[] {
	return (
		news
			.find((entry) => entry.steamId === steamId)
			?.strikes.map((strike) => strike.key) ?? []
	);
}

export function totalsOf(steamId: string) {
	return database
		.documents("renown_weapon_mastery")
		.find((doc) => doc._id === steamId) as
		| { counts: Record<string, Record<string, number>>; paid: string[] }
		| undefined;
}

/** Rocket Launcher Ranks I to IV in one report. */
export const rocketToFour: WeaponEntry = {
	defindex: ROCKET_LAUNCHER,
	giants: 75,
	kills: 1500,
	tankDamage: 500_000,
};

/** Each weapon test file calls this once: mocks, a fresh state per test. */
export function useWeaponsRoutes(): void {
	beforeAll(mockModules);
	beforeEach(() => {
		database.clear();
		authSession = null;
		totalsDown = false;
		reportCounter = 0;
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
