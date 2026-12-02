import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import {
	DEFAULT_SEASON,
	findMissionWaves,
	type TimedRunMerc,
	type TimerBoard,
	type TimerCompare,
	type TimerFeedEntry,
	type TimerIndex,
	type TimerOutcome,
	type TimerPlayer,
	type TimerRanking,
	type TimerRunDetail,
	type TimerSubmitAnswer,
	timerPoints,
	timerTierForPlace,
} from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";

// Example data only: the mercs, servers and runs below are made up.

interface AuthSession {
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = "renown-test-sync-token-012345678901234567890123";

process.env.NODE_ENV = "production";

/**
 * Personal bests whose first read answers "none yet", as when another
 * write lands between this run's read and its write.
 */
const staleBests = new Set<string>();

function personalBests() {
	const collection = database.collection("renown_timer_pbs");
	return {
		...collection,
		findOne: async (filter: Record<string, unknown>, options?: unknown) => {
			const id = filter._id;
			if (typeof id === "string" && staleBests.delete(id)) {
				return null;
			}
			return await collection.findOne(filter, options);
		},
		// MongoDB refuses a second document with the same _id.
		insertOne: async (document: Record<string, unknown>) => {
			if (await collection.findOne({ _id: document._id })) {
				throw Object.assign(new Error("E11000 duplicate key"), {
					code: 11_000,
				});
			}
			return collection.insertOne(document);
		},
	};
}

mock.module("@renown/db", () => ({
	client: {
		collection: (name: string) =>
			name === "renown_timer_pbs" ? personalBests() : database.collection(name),
	},
}));
const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: "http://localhost:3000",
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: "http://localhost:3000",
};
mock.module("@renown/env/server", () => ({ env: testEnv }));
mock.module("@renown/auth", () => ({
	auth: {
		api: { getSession: async () => authSession },
		handler: async () => new Response("Not implemented", { status: 501 }),
	},
}));
mock.module("evlog", () => ({ initLogger: () => undefined }));
mock.module("evlog/better-auth", () => ({
	createAuthMiddleware:
		() => async (_log: unknown, _headers: Headers, _path: string) =>
			undefined,
}));
mock.module("evlog/hono", () => ({
	evlog:
		() => async (context: MiddlewareContext, next: () => Promise<void>) => {
			context.set("log", {});
			await next();
		},
}));
mock.module("evlog/fs", () => ({ createFsDrain: () => undefined }));

const { default: app } = await import("./index");

/** Doe's Drill: a stock mission of 8 waves. */
const MISSION = "mvm_decoy";
const WAVES = 8;
const START = Date.parse("2026-11-20T12:00:00.000Z");

const mercs = Array.from({ length: 8 }, (_, index) => ({
	id: `timer-merc-${index + 1}`,
	name: `Example Runner ${index + 1}`,
	steamId: `76561198000001${String(index + 1).padStart(3, "0")}`,
}));
type Merc = (typeof mercs)[number];
const [ada, ben, cy, dee, eve] = mercs as [Merc, Merc, Merc, Merc, Merc];

let runCounter = 0;
/** The API's clock, moved a minute on for every run. */
let clock = START;

function squadOf(...members: Merc[]): TimedRunMerc[] {
	return members.map((merc) => ({
		className: "soldier",
		displayName: merc.name,
		fromStart: true,
		steamId: merc.steamId,
	}));
}

/** A merc who joined after the first wave. */
function lateJoiner(merc: Merc): TimedRunMerc {
	return { ...(squadOf(merc)[0] as TimedRunMerc), fromStart: false };
}

/** Even splits, one per wave, ending on the run time. */
function evenSplits(waves: number, totalMs: number): number[] {
	return Array.from({ length: waves }, (_, index) =>
		Math.round((totalMs * (index + 1)) / waves)
	);
}

function runBody(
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

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

async function postRun(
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
async function run(
	timeMs: number,
	squad: TimedRunMerc[],
	fields: Record<string, unknown> = {}
): Promise<TimerSubmitAnswer> {
	const answer = await postRun(runBody(timeMs, squad, fields));
	expect(answer.data.error).toBeUndefined();
	expect(answer.status).toBe(201);
	return answer.data;
}

async function getJson<T>(path: string): Promise<T> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
}

function outcome(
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

function useSeason(id: string): void {
	database.seed("renown_game_config", [
		{ _id: "current", season: { ...DEFAULT_SEASON, id } },
	]);
}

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

describe("Submitting a timed run", () => {
	test("only a known game server with the sync token may submit", async () => {
		expect((await postRun(runBody(600_000, squadOf(ada)), null)).status).toBe(
			503
		);
		expect(
			(await postRun(runBody(600_000, squadOf(ada)), "wrong-token")).status
		).toBe(503);
		expect(
			(
				await postRun(
					runBody(600_000, squadOf(ada), { serverId: "stranger-01" })
				)
			).status
		).toBe(403);
		const form = await request("/api/renown/timer/runs", {
			body: "x=1",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/x-www-form-urlencoded",
			},
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_timed_runs")).toHaveLength(0);
	});

	test("a run that breaks the timer rules is refused", async () => {
		const refused = async (body: Record<string, unknown>) => {
			const answer = await postRun(body);
			expect(answer.status).toBe(400);
			return answer.data.error;
		};
		expect(
			await refused(
				runBody(600_000, squadOf(ada), { splitsMs: evenSplits(7, 600_000) })
			)
		).toBe("Run splits do not match the mission's waves");
		const tooFast = evenSplits(WAVES, 600_000);
		tooFast[1] = (tooFast[0] ?? 0) + 5000;
		expect(
			await refused(runBody(600_000, squadOf(ada), { splitsMs: tooFast }))
		).toBe("A wave was cleared faster than a wave can be");
		expect(
			await refused(
				runBody(600_000, squadOf(ada), {
					splitsMs: evenSplits(WAVES, 590_000),
				})
			)
		).toBe("The last split must be the run time");
		expect(await refused(runBody(600_000, [lateJoiner(ada)]))).toBe(
			"Nobody played the run from the start"
		);
		expect(
			await refused(runBody(600_000, [...squadOf(ada), ...squadOf(ada)]))
		).toBe("A merc is listed twice");
		expect(
			await refused(runBody(600_000, squadOf(ada), { startWave: 3 }))
		).toBe("Only Blitz starts after wave 1");
		// The schema is strict: no unknown field, no short Steam ID.
		expect(
			await refused(runBody(600_000, squadOf(ada), { cheats: true }))
		).toBe("Invalid timed run");
		expect(
			await refused(
				runBody(600_000, [
					{ ...(squadOf(ada)[0] as TimedRunMerc), steamId: "123" },
				])
			)
		).toBe("Invalid timed run");
		expect(
			await refused(runBody(600_000, squadOf(ada), { track: "moon" }))
		).toBe("Invalid timed run");
		expect(database.documents("renown_timed_runs")).toHaveLength(0);
	});

	test("a run finished outside the clock window is refused", async () => {
		const body = runBody(600_000, squadOf(ada));
		setSystemTime(new Date(clock + 301_000));
		expect((await postRun(body)).status).toBe(409);
		expect(database.documents("renown_timer_pbs")).toHaveLength(0);
	});

	test("a mission outside the catalog takes any number of waves", async () => {
		const answer = await run(200_000, squadOf(ada), {
			missionId: "mvm_example_custom",
			splitsMs: evenSplits(3, 200_000),
		});
		expect(findMissionWaves("mvm_example_custom")).toBeUndefined();
		expect(answer.outcomes).toHaveLength(4);
	});

	test("Blitz is timed from its start wave", async () => {
		const blitzWaves = WAVES - 5 + 1;
		const wrong = await postRun(
			runBody(300_000, squadOf(ada), {
				splitsMs: evenSplits(WAVES, 300_000),
				startWave: 5,
				track: "blitz",
			})
		);
		expect(wrong.status).toBe(400);
		const answer = await run(300_000, squadOf(ada), {
			splitsMs: evenSplits(blitzWaves, 300_000),
			startWave: 5,
			track: "blitz",
		});
		expect(outcome(answer, ada.steamId, "any", "all").record).toBe(true);
	});

	test("the first clear sets the record and a repeat changes nothing", async () => {
		const body = runBody(600_000, squadOf(ada));
		const first = await postRun(body);
		expect(first.status).toBe(201);
		expect(first.data.runId).toBe("teufort-01:run-1");
		expect(first.data.accepted).toBe(true);
		// One merc, on "any" and "solo", all time and this season.
		expect(first.data.outcomes).toHaveLength(4);
		for (const entry of first.data.outcomes) {
			expect(entry).toMatchObject({
				finishers: 1,
				firstClear: true,
				improvedPersonalBest: true,
				personalBestGainMs: null,
				place: 1,
				record: true,
				recordGainMs: null,
				steamId: ada.steamId,
			});
		}
		expect(
			first.data.outcomes.map((entry) => `${entry.category}/${entry.period}`)
		).toEqual(["any/all", "any/season-0", "solo/all", "solo/season-0"]);

		const pbs = database.documents("renown_timer_pbs");
		const feed = database.documents("renown_timer_feed");
		expect(pbs).toHaveLength(4);
		// A first clear is a record; the season board shows it as the record
		// too, so it is not also a season record.
		expect(feed.map((entry) => `${entry.kind}/${entry.category}`)).toEqual([
			"record/any",
			"record/solo",
		]);

		const repeat = await postRun(body);
		expect(repeat.status).toBe(202);
		expect(repeat.data).toEqual(first.data);
		expect(database.documents("renown_timer_pbs")).toEqual(pbs);
		expect(database.documents("renown_timer_feed")).toEqual(feed);
		expect(database.documents("renown_timed_runs")).toHaveLength(1);
	});

	test("a faster run improves the personal best and a slower one never overwrites it", async () => {
		await run(600_000, squadOf(ada));
		// Slower overall, but its first wave was the fastest yet.
		const slowerSplits = evenSplits(WAVES, 640_000);
		slowerSplits[0] = 50_000;
		const slower = await run(640_000, squadOf(ada), {
			splitsMs: slowerSplits,
		});
		expect(outcome(slower, ada.steamId, "any", "all")).toMatchObject({
			firstClear: false,
			improvedPersonalBest: false,
			personalBestGainMs: null,
			place: 1,
			record: false,
		});
		const pb = database
			.documents("renown_timer_pbs")
			.find(
				(doc) =>
					doc.steamId === ada.steamId &&
					doc.category === "any" &&
					doc.period === "all"
			);
		expect(pb).toMatchObject({ runId: "teufort-01:run-1", timeMs: 600_000 });
		// Best segments count every finish, PB or not.
		const segments = pb?.bestSegmentsMs as number[] | undefined;
		expect(segments?.[0]).toBe(50_000);
		expect(segments?.[1]).toBe(75_000);

		const faster = await run(580_000, squadOf(ada));
		expect(outcome(faster, ada.steamId, "any", "all")).toMatchObject({
			improvedPersonalBest: true,
			personalBestGainMs: 20_000,
			place: 1,
			record: true,
			recordGainMs: 20_000,
		});
		const feed = await getJson<{ entries: TimerFeedEntry[] }>(
			"/api/renown/timer/recent"
		);
		expect(feed.entries[0]).toMatchObject({
			category: "any",
			gainMs: 20_000,
			kind: "record",
			runId: "teufort-01:run-3",
			timeMs: 580_000,
			title: "Doe's Drill",
		});
	});

	test("a slower write never replaces a faster personal best stored meanwhile", async () => {
		await run(500_000, squadOf(ada));
		// This run reads no personal best yet, as if the 500 s run was
		// written while it was being judged.
		for (const doc of database.documents("renown_timer_pbs")) {
			staleBests.add(String(doc._id));
		}
		const answer = await run(550_000, squadOf(ada));
		expect(outcome(answer, ada.steamId, "any", "all").firstClear).toBe(true);
		const stored = database.documents("renown_timer_pbs");
		expect(stored).toHaveLength(4);
		for (const doc of stored) {
			expect(doc).toMatchObject({
				runId: "teufort-01:run-1",
				timeMs: 500_000,
			});
		}
		// The merc's place is that of the time that stayed.
		expect(outcome(answer, ada.steamId, "any", "all").place).toBe(1);
	});

	test("a tie keeps the older run on top", async () => {
		await run(600_000, squadOf(ada));
		const tie = await run(600_000, squadOf(ben));
		expect(outcome(tie, ben.steamId, "any", "all")).toMatchObject({
			finishers: 2,
			firstClear: true,
			place: 2,
			record: false,
			recordGainMs: null,
		});
		const board = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(board.rows.map((row) => row.squad[0]?.steamId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
		expect(board.rows[1]?.gapMs).toBe(0);
	});

	test("season boards start over while all-time records stay", async () => {
		await run(500_000, squadOf(ada));
		useSeason("season-1");
		const answer = await run(600_000, squadOf(ben));
		expect(outcome(answer, ben.steamId, "any", "all")).toMatchObject({
			place: 2,
			record: false,
		});
		expect(outcome(answer, ben.steamId, "any", "season-1")).toMatchObject({
			finishers: 1,
			place: 1,
			record: true,
		});
		const feed = await getJson<{ entries: TimerFeedEntry[] }>(
			"/api/renown/timer/recent?limit=50"
		);
		expect(
			feed.entries
				.filter((entry) => entry.runId === "teufort-01:run-2")
				.map((entry) => `${entry.kind}/${entry.category}`)
		).toEqual(["season-record/any", "season-record/solo"]);

		const seasonBoard = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission&period=season-1`
		);
		expect(seasonBoard.rows.map((row) => row.timeMs)).toEqual([600_000]);
		const allBoard = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(allBoard.rows.map((row) => row.timeMs)).toEqual([500_000, 600_000]);
		const detail = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-2"
		);
		expect(detail.seasonId).toBe("season-1");
	});

	test("a merc who joined after the first wave gets no time", async () => {
		const answer = await run(600_000, [...squadOf(ada), lateJoiner(ben)]);
		expect(new Set(answer.outcomes.map((entry) => entry.steamId))).toEqual(
			new Set([ada.steamId])
		);
		// The squad class counts the mercs in from the start: a solo run.
		expect(new Set(answer.outcomes.map((entry) => entry.category))).toEqual(
			new Set(["any", "solo"])
		);
		expect(
			database
				.documents("renown_timer_pbs")
				.filter((doc) => doc.steamId === ben.steamId)
		).toHaveLength(0);
		const detail = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-1"
		);
		expect(detail.squad).toEqual([
			{ displayName: ada.name, fromStart: true, steamId: ada.steamId },
			{ displayName: ben.name, fromStart: false, steamId: ben.steamId },
		]);
	});

	test("every run counts on any and on its squad size class", async () => {
		const categories = (answer: TimerSubmitAnswer) => [
			...new Set(answer.outcomes.map((entry) => entry.category)),
		];
		expect(categories(await run(600_000, squadOf(ada, ben)))).toEqual([
			"any",
			"duo",
		]);
		const small = await run(600_000, squadOf(ada, ben, cy));
		expect(categories(small)).toEqual(["any", "small"]);
		// Three mercs, two boards, two periods.
		expect(small.outcomes).toHaveLength(12);
		expect(
			categories(await run(600_000, squadOf(ada, ben, cy, dee, eve)))
		).toEqual(["any", "full"]);
	});
});

describe("Timer boards", () => {
	test("a squad run shows once, ranked by time, with points and paging", async () => {
		await run(600_000, squadOf(ada, ben));
		await run(550_000, squadOf(cy));
		await run(700_000, squadOf(dee));
		// Ada's slower solo run is not her best: it does not show.
		await run(650_000, squadOf(ada));

		const response = await request(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(response.headers.get("cache-control")).toContain("public");
		const board = (await response.json()) as TimerBoard;
		expect(board).toMatchObject({
			category: "any",
			finishers: 4,
			missionId: MISSION,
			period: "all",
			total: 3,
			track: "mission",
			you: null,
		});
		expect(
			board.rows.map((row) => [row.place, row.timeMs, row.gapMs, row.points])
		).toEqual([
			[1, 550_000, 0, timerPoints(1, 4, WAVES)],
			[2, 600_000, 50_000, timerPoints(2, 4, WAVES)],
			[3, 700_000, 150_000, timerPoints(3, 4, WAVES)],
		]);
		expect(board.rows[1]?.squad.map((merc) => merc.steamId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
		expect(board.rows[1]?.splitsMs).toHaveLength(WAVES);

		authSession = { user: { id: dee.id, name: dee.name } };
		const paged = await request(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission&offset=1&limit=1`
		);
		expect(paged.headers.get("cache-control")).toContain("private");
		const page = (await paged.json()) as TimerBoard;
		expect(page.rows.map((row) => row.place)).toEqual([2]);
		expect(page.you).toMatchObject({ place: 3, timeMs: 700_000 });

		const duo = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission&category=duo`
		);
		expect(duo.total).toBe(1);
		expect(duo.finishers).toBe(2);

		expect(
			(
				await request(
					`/api/renown/timer/board?missionId=${MISSION}&track=mission&limit=101`
				)
			).status
		).toBe(400);
		expect(
			(await request("/api/renown/timer/board?missionId=Bad!&track=mission"))
				.status
		).toBe(400);
	});

	test("the index lists catalog missions and every board with runs", async () => {
		await run(600_000, squadOf(ada));
		await run(300_000, squadOf(ben), {
			splitsMs: evenSplits(4, 300_000),
			startWave: 5,
			track: "blitz",
		});
		authSession = { user: { id: ada.id, name: ada.name } };
		const index = await getJson<TimerIndex>("/api/renown/timer");
		expect(index.seasonId).toBe("season-0");
		const decoy = index.missions.find(
			(mission) => mission.missionId === MISSION && mission.track === "mission"
		);
		expect(decoy).toMatchObject({
			finishers: 1,
			mapId: "mvm_decoy",
			title: "Doe's Drill",
			waves: WAVES,
			you: { place: 1, timeMs: 600_000 },
		});
		expect(decoy?.record?.timeMs).toBe(600_000);
		expect(decoy?.seasonRecord?.timeMs).toBe(600_000);
		const blitz = index.missions.find(
			(mission) => mission.missionId === MISSION && mission.track === "blitz"
		);
		expect(blitz).toMatchObject({ finishers: 1, waves: 4, you: null });
		// A catalog mission nobody has cleared still has its empty board.
		const empty = index.missions.find(
			(mission) => mission.missionId !== MISSION && mission.track === "mission"
		);
		expect(empty).toMatchObject({ finishers: 0, record: null });
	});

	test("the recent feed is newest first and capped", async () => {
		await run(600_000, squadOf(ada));
		await run(590_000, squadOf(ben));
		const feed = await getJson<{ entries: TimerFeedEntry[] }>(
			"/api/renown/timer/recent?limit=1"
		);
		expect(feed.entries).toHaveLength(1);
		expect(feed.entries[0]).toMatchObject({
			gainMs: 10_000,
			kind: "record",
			runId: "teufort-01:run-2",
		});
		expect((await request("/api/renown/timer/recent?limit=51")).status).toBe(
			400
		);
	});
});

describe("Timer ranking and players", () => {
	test("points add up over boards and give a rank title", async () => {
		// Doe's Drill: Ada, then Ben, then Cy.
		await run(500_000, squadOf(ada));
		await run(600_000, squadOf(ben));
		await run(700_000, squadOf(cy));
		// A second board where Ben holds the record.
		await run(200_000, squadOf(ben), {
			missionId: "mvm_example_custom",
			splitsMs: evenSplits(3, 200_000),
		});

		authSession = { user: { id: cy.id, name: cy.name } };
		const ranking = await getJson<TimerRanking>("/api/renown/timer/ranking");
		const benPoints = timerPoints(2, 3, WAVES) + timerPoints(1, 1, 3);
		const adaPoints = timerPoints(1, 3, WAVES);
		const cyPoints = timerPoints(3, 3, WAVES);
		expect(ranking.ranked).toBe(3);
		expect(
			ranking.rows.map((row) => [
				row.steamId,
				row.points,
				row.records,
				row.runs,
				row.place,
				row.tierId,
			])
		).toEqual([
			[ben.steamId, benPoints, 1, 2, 1, "collectors"],
			[ada.steamId, adaPoints, 1, 1, 2, timerTierForPlace(2, 3).id],
			[cy.steamId, cyPoints, 0, 1, 3, timerTierForPlace(3, 3).id],
		]);
		expect(ranking.you?.steamId).toBe(cy.steamId);

		const paged = await getJson<TimerRanking>(
			"/api/renown/timer/ranking?offset=2&limit=1"
		);
		expect(paged.rows.map((row) => row.place)).toEqual([3]);

		const season = await getJson<TimerRanking>(
			"/api/renown/timer/ranking?period=season-0"
		);
		expect(season.period).toBe("season-0");
		expect(season.rows.map((row) => row.points)).toEqual([
			benPoints,
			adaPoints,
			cyPoints,
		]);
		const future = await getJson<TimerRanking>(
			"/api/renown/timer/ranking?period=season-9"
		);
		expect(future).toMatchObject({ ranked: 0, rows: [], you: null });
	});

	test("a tie on points goes to more records, then the merc seen first", async () => {
		await run(500_000, squadOf(ada));
		await run(500_000, squadOf(ben), {
			missionId: "mvm_example_custom",
			splitsMs: evenSplits(WAVES, 500_000),
		});
		const ranking = await getJson<TimerRanking>("/api/renown/timer/ranking");
		expect(ranking.rows[0]?.points).toBe(ranking.rows[1]?.points);
		expect(ranking.rows.map((row) => row.steamId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
	});

	test("a player page lists every personal best with its place", async () => {
		await run(500_000, squadOf(ada, ben));
		useSeason("season-1");
		await run(520_000, squadOf(ben));

		expect(
			(await request(`/api/renown/timer/players/${eve.steamId}`)).status
		).toBe(404);
		expect((await request("/api/renown/timer/players/nope")).status).toBe(400);

		const player = await getJson<TimerPlayer>(
			`/api/renown/timer/players/${ben.steamId}`
		);
		expect(player).toMatchObject({
			displayName: ben.name,
			steamId: ben.steamId,
		});
		expect(
			player.personalBests
				.map((pb): unknown[] => [
					pb.category,
					pb.timeMs,
					pb.place,
					pb.seasonBestMs,
				])
				.sort()
		).toEqual(
			[
				["any", 500_000, 1, 520_000],
				["duo", 500_000, 1, null],
				["solo", 520_000, 1, 520_000],
			].sort()
		);
		const any = player.personalBests.find((pb) => pb.category === "any");
		expect(any).toMatchObject({
			finishers: 2,
			points: timerPoints(1, 2, WAVES),
			runId: "teufort-01:run-1",
			title: "Doe's Drill",
			track: "mission",
		});
		expect(any?.bestSegmentsMs).toHaveLength(WAVES);
		// Ada ran the same run, so she ties on everything; the Steam ID
		// settles it.
		expect(player.ranking).toMatchObject({ place: 2, records: 1, runs: 1 });
		expect(player.seasonRanking).toMatchObject({ place: 1, runs: 1 });
	});
});

describe("Timer run detail and comparison", () => {
	test("a run shows its splits next to the record and loses its place when beaten", async () => {
		await run(600_000, squadOf(ada));
		await run(550_000, squadOf(ben));
		const first = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-1"
		);
		expect(first).toMatchObject({
			category: "any",
			mapId: "mvm_decoy",
			missionId: MISSION,
			place: 2,
			runId: "teufort-01:run-1",
			seasonId: "season-0",
			startWave: 1,
			timeMs: 600_000,
			title: "Doe's Drill",
			track: "mission",
		});
		expect(first.record).toMatchObject({
			gapMs: 0,
			place: 1,
			runId: "teufort-01:run-2",
			timeMs: 550_000,
		});
		expect(first.record?.squad.map((merc) => merc.steamId)).toEqual([
			ben.steamId,
		]);

		await run(540_000, squadOf(ada));
		const replaced = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-1"
		);
		expect(replaced.place).toBeNull();
		const solo = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-3?category=solo"
		);
		expect(solo).toMatchObject({ category: "solo", place: 1 });

		expect(
			(await request("/api/renown/timer/runs/teufort-01:missing")).status
		).toBe(404);
		expect((await request("/api/renown/timer/runs/bad id")).status).toBe(404);
	});

	test("the game server gets the records and each merc's splits", async () => {
		await run(500_000, squadOf(ada, ben));
		useSeason("season-1");
		await run(560_000, squadOf(cy));
		const compare = await getJson<TimerCompare>(
			`/api/renown/timer/compare?missionId=${MISSION}&track=mission&steamIds=${ada.steamId},${cy.steamId},${eve.steamId}`
		);
		expect(compare).toMatchObject({
			category: "any",
			missionId: MISSION,
			record: {
				displayName: `${ada.name}, ${ben.name}`,
				splitsMs: evenSplits(WAVES, 500_000),
				timeMs: 500_000,
			},
			seasonRecord: { displayName: cy.name, timeMs: 560_000 },
			track: "mission",
		});
		expect(compare.mercs).toEqual([
			{
				personalBestMs: 500_000,
				personalBestSplitsMs: evenSplits(WAVES, 500_000),
				place: 1,
				seasonBestMs: null,
				steamId: ada.steamId,
			},
			{
				personalBestMs: 560_000,
				personalBestSplitsMs: evenSplits(WAVES, 560_000),
				place: 2,
				seasonBestMs: 560_000,
				steamId: cy.steamId,
			},
			{
				personalBestMs: null,
				personalBestSplitsMs: [],
				place: null,
				seasonBestMs: null,
				steamId: eve.steamId,
			},
		]);

		const tooMany = Array.from(
			{ length: 11 },
			(_, index) => `76561198000002${String(index).padStart(3, "0")}`
		).join(",");
		expect(
			(
				await request(
					`/api/renown/timer/compare?missionId=${MISSION}&track=mission&steamIds=${tooMany}`
				)
			).status
		).toBe(400);
		const empty = await getJson<TimerCompare>(
			"/api/renown/timer/compare?missionId=mvm_nobody&track=elite"
		);
		expect(empty).toMatchObject({
			mercs: [],
			record: null,
			seasonRecord: null,
		});
	});
});
