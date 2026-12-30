import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setSystemTime,
} from "bun:test";
import {
	DEFAULT_SEASON,
	type TimedRunMerc,
	type TimerOutcome,
	type TimerSubmitAnswer,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { refusingDuplicateIds } from "./test-helpers/collection-faults";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";

// The app as the timer route tests (timer-routes, timer-boards-routes,
// timer-ranking-routes) load it, with a clock moved a minute on for every
// run. Example data only: the mercs, servers and runs are made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
export const syncToken = TEST_SYNC_TOKEN;
const testEnv = createTestEnv();

/**
 * Personal bests whose first read answers "none yet", as when another
 * write lands between this run's read and its write.
 */
export const staleBests = new Set<string>();

/** How many times the personal bests were queried, for the read counts. */
export const bestQueries = { count: 0 };

function personalBests() {
	const collection = refusingDuplicateIds(
		database.collection("renown_timer_pbs")
	);
	return {
		...collection,
		countDocuments: (filter: Record<string, unknown>) => {
			bestQueries.count += 1;
			return collection.countDocuments(filter);
		},
		find: (filter: Record<string, unknown>) => {
			bestQueries.count += 1;
			return collection.find(filter);
		},
		findOne: async (filter: Record<string, unknown>, options?: unknown) => {
			const id = filter._id;
			if (typeof id === "string" && staleBests.delete(id)) {
				return null;
			}
			return await collection.findOne(filter, options);
		},
	};
}

function collectionOf(name: string) {
	if (name === "renown_timer_pbs") {
		return personalBests();
	}
	const collection = database.collection(name);
	return name === "renown_timer_feed"
		? refusingDuplicateIds(collection)
		: collection;
}

/** The database as the app reads it, for work no route starts. */
export const appDb = { collection: collectionOf } as unknown as Db;

function mockModules(): void {
	mockRouteModules({
		collection: collectionOf,
		env: testEnv,
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const { request } = createRequests(app);

/** Doe's Drill: a stock mission of 8 waves. */
export const MISSION = "mvm_decoy";
export const WAVES = 8;
export const START = Date.parse("2026-11-20T12:00:00.000Z");

export const mercs = Array.from({ length: 8 }, (_, index) => ({
	id: `timer-merc-${index + 1}`,
	name: `Example Runner ${index + 1}`,
	steamId: `76561198000001${String(index + 1).padStart(3, "0")}`,
}));
export type Merc = (typeof mercs)[number];
export const [ada, ben, cy, dee, eve] = mercs as [Merc, Merc, Merc, Merc, Merc];

let runCounter = 0;
/** The API's clock, moved a minute on for every run. */
export let clock = START;

/** Signs a test user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

export function squadOf(...members: Merc[]): TimedRunMerc[] {
	return members.map((merc) => ({
		className: "soldier",
		displayName: merc.name,
		fromStart: true,
		steamId: merc.steamId,
	}));
}

/** A merc who joined after the first wave. */
export function lateJoiner(merc: Merc): TimedRunMerc {
	return { ...(squadOf(merc)[0] as TimedRunMerc), fromStart: false };
}

/** Even splits, one per wave, ending on the run time. */
export function evenSplits(waves: number, totalMs: number): number[] {
	return Array.from({ length: waves }, (_, index) =>
		Math.round((totalMs * (index + 1)) / waves)
	);
}

export function runBody(
	timeMs: number,
	squad: TimedRunMerc[],
	fields: Record<string, unknown> = {}
): Record<string, unknown> {
	runCounter += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		durationMs: timeMs,
		finishedAt: new Date(clock).toISOString(),
		mapId: "mvm_decoy",
		missionId: MISSION,
		runId: `run-${runCounter}`,
		serverId: "teufort-01",
		splitsMs: evenSplits(WAVES, timeMs),
		squad,
		startWave: 1,
		track: "mission",
		...fields,
	};
}

export async function postRun(
	body: unknown,
	token: string | null = syncToken
): Promise<{ data: TimerSubmitAnswer & { error?: string }; status: number }> {
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	if (token) {
		headers.authorization = `Bearer ${token}`;
	}
	const response = await request("/api/renown/timer/runs", {
		body: JSON.stringify(body),
		headers,
		method: "POST",
	});
	return { data: (await response.json()) as never, status: response.status };
}

/** Submits a run that must be accepted. */
export async function run(
	timeMs: number,
	squad: TimedRunMerc[],
	fields: Record<string, unknown> = {}
): Promise<TimerSubmitAnswer> {
	const answer = await postRun(runBody(timeMs, squad, fields));
	expect(answer.data.error).toBeUndefined();
	expect(answer.status).toBe(201);
	return answer.data;
}

export async function getJson<T>(path: string): Promise<T> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
}

export function outcome(
	answer: TimerSubmitAnswer,
	steamId: string,
	category: string,
	period: string
): TimerOutcome {
	const found = answer.outcomes.find(
		(entry) =>
			entry.steamId === steamId &&
			entry.category === category &&
			entry.period === period
	);
	if (!found) {
		throw new Error(`No outcome for ${steamId} ${category} ${period}`);
	}
	return found;
}

/** The season a run counts in with no saved config: the launch season. */
export const LAUNCH_SEASON = DEFAULT_SEASON.id;
/** A later season, for useSeason. */
export const NEXT_SEASON = "season-2";

/** Saves the default season under another id, as a new season would be. */
export function useSeason(id: string): void {
	database.seed("renown_game_config", [
		{ _id: "current", season: { ...DEFAULT_SEASON, id } },
	]);
}

/** Each timer test file calls this once: mocks, a fresh state per test. */
export function useTimerRoutes(): void {
	beforeAll(mockModules);
	beforeEach(() => {
		database.clear();
		authSession = null;
		staleBests.clear();
		runCounter = 0;
		clock = START;
		setSystemTime(new Date(clock));
		database.seed(
			"account",
			mercs.map((merc) => ({
				accountId: merc.steamId,
				providerId: "steam",
				userId: merc.id,
			}))
		);
	});
	afterAll(() => {
		setSystemTime();
	});
}
