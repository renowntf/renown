import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import {
	type CompletionistsAnswer,
	DEFAULT_ADMIN_CONFIG,
	entryPlaylistId,
	findMissionWaves,
	getPlaylistStates,
	missionKey,
	type PlaylistEntry,
	roundStarts,
	withSeasonCommunityMaps,
} from "@renown/game-data";

import {
	database,
	downCollections,
	makePayload,
	postJson,
	realFetch,
	request,
	resetRouteInvariants,
	syncToken,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";
import { seasonInForce } from "./tunables-store";

// The Completionists board (GET /api/renown/stats/completionists): mercs by
// missions in rotation cleared in their round, the earliest last clear
// first on a tie. Example data only: the mercs, servers and runs below are
// made up.

useRenownRoutes();
const { forgetCompletionists } = await import("./routes/completionists");

const PATH = "/api/renown/stats/completionists";
const NOW = Date.parse("2026-11-20T13:17:00.000Z");
const ADA = "76561198000000071";
const BEN = "76561198000000072";
const CAL = "76561198000000073";
const DAN = "76561198000000074";
const EVE = "76561198000000075";
const FAY = "76561198000000076";

// The schedule as the route reads it with no stored config: the defaults,
// with the season's community maps (config-store.ts readRenownConfig).
const AT = new Date(NOW);
const config = withSeasonCommunityMaps(
	DEFAULT_ADMIN_CONFIG,
	seasonInForce(DEFAULT_ADMIN_CONFIG, AT),
	AT
);
const states = getPlaylistStates(AT, config);
const entries = states.flatMap((state) => state.current.entries);
const starts = roundStarts(states);
/** The latest round start in rotation: every clear after it counts. */
const LATEST = Math.max(...entries.map((entry) => starts.get(entry.id) ?? 0));
/** The entries a run row can clear: a mission, or an Expedition's map. */
const clearable = entries.filter(
	(entry) => entry.popfile !== null || entry.mode === "expedition"
);
/** Two Missions entries, each cleared by its own mission only. */
const missions = entries.filter(
	(entry) => entryPlaylistId(entry.id) === "missions" && entry.popfile
);

const keptKey = testEnv.STEAM_API_KEY;
let runs = 0;

/** A stored run row that clears this entry (an Expedition by a star). */
function clearRow(
	steamId: string,
	entry: PlaylistEntry,
	at: number,
	extra: Record<string, unknown> = {}
) {
	runs += 1;
	const expedition = entry.mode === "expedition";
	return {
		completed: !expedition,
		displayName: `Example Merc ${steamId.slice(-2)}`,
		map: entry.mapId,
		missionId: missionKey(entry.popfile ?? entry.mapId),
		mode: entry.mode,
		playlistId: entryPlaylistId(entry.id),
		runId: `example-completionist-run-${runs}`,
		serverId: "teufort-01",
		stars: expedition ? 1 : 3,
		steamId,
		syncedAt: new Date(at),
		...extra,
	};
}

async function board(): Promise<CompletionistsAnswer> {
	const response = await request(PATH);
	expect(response.status).toBe(200);
	return (await response.json()) as CompletionistsAnswer;
}

describe("Completionists board", () => {
	beforeEach(() => {
		resetRouteInvariants();
		forgetCompletionists();
		setSystemTime(new Date(NOW));
	});

	afterEach(() => {
		globalThis.fetch = realFetch;
		testEnv.STEAM_API_KEY = keptKey;
	});

	afterAll(() => {
		setSystemTime();
	});

	test("the schedule has missions to clear, every round begun before now", () => {
		expect(entries.length).toBeGreaterThan(0);
		expect(missions.length).toBeGreaterThanOrEqual(2);
		expect(LATEST).toBeLessThan(NOW - 60_000);
	});

	test("no clear: no row, and every mission in rotation counted", async () => {
		const response = await request(PATH);
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const answer = (await response.json()) as CompletionistsAnswer;
		expect(answer.total).toBe(entries.length);
		expect(answer.rows).toEqual([]);
	});

	test("the most missions cleared first, then the earliest last clear", async () => {
		const [first, second] = missions as [PlaylistEntry, PlaylistEntry];
		database.seed("renown_run_sessions", [
			...clearable.map((entry, index) =>
				clearRow(ADA, entry, LATEST + (index + 1) * 1000)
			),
			clearRow(BEN, first, LATEST + 1000),
			clearRow(BEN, second, LATEST + 2000),
			// A second clear of a mission keeps the first one's time.
			clearRow(BEN, first, LATEST + 50_000),
			clearRow(CAL, first, LATEST + 500),
			clearRow(CAL, second, LATEST + 3000),
			// A lost run and a clear from before the round count for nothing.
			clearRow(DAN, first, LATEST + 1000, { completed: false, stars: 0 }),
			clearRow(DAN, second, (starts.get(second.id) ?? 0) - 60_000),
		]);
		const answer = await board();
		expect(answer.total).toBe(entries.length);
		expect(
			answer.rows.map((row) => [row.rank, row.steamId, row.cleared, row.full])
		).toEqual([
			[1, ADA, clearable.length, clearable.length === entries.length],
			[2, BEN, 2, false],
			[3, CAL, 2, false],
		]);
		expect(answer.rows[1]?.lastClearAt).toBe(
			new Date(LATEST + 2000).toISOString()
		);
		expect(answer.rows[1]?.displayName).toBe("Example Merc 72");
	});

	test("a won run a game server reports is a clear", async () => {
		const [entry] = missions as [PlaylistEntry];
		const missionId = missionKey(entry.popfile ?? "");
		const response = await postJson(
			"/api/renown/server-sync",
			makePayload({
				map: entry.mapId,
				playlistId: "missions",
				run: {
					completed: true,
					ducksEarned: 3,
					durationSeconds: 1500,
					missionId,
					runId: "example-completionist-sync-run",
					stars: 3,
					wave: findMissionWaves(missionId) ?? 8,
					waveStars: [],
				},
				steamId: EVE,
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(response.status).toBe(202);
		const answer = await board();
		expect(answer.rows.map((row) => [row.steamId, row.cleared])).toEqual([
			[EVE, 1],
		]);
	});

	test("a merc shows by their Steam name, not the reported number (#1094)", async () => {
		const [entry] = missions as [PlaylistEntry];
		testEnv.STEAM_API_KEY = "0123456789abcdef0123456789abcdef";
		globalThis.fetch = (() =>
			Promise.resolve(
				Response.json({
					response: { players: [{ personaname: "Fay", steamid: FAY }] },
				})
			)) as unknown as typeof fetch;
		database.seed("renown_run_sessions", [
			clearRow(FAY, entry, LATEST + 1000, { displayName: "Steam 000076" }),
		]);
		expect((await board()).rows.map((row) => row.displayName)).toEqual(["Fay"]);
	});

	test("the newest clear counts after 20,000 others (#1159)", async () => {
		const [entry] = missions as [PlaylistEntry];
		database.seed("renown_run_sessions", [
			...Array.from({ length: 20_000 }, () =>
				clearRow(ADA, entry, LATEST + 1000)
			),
			clearRow(BEN, entry, LATEST + 2000),
		]);
		expect((await board()).rows.map((row) => row.steamId)).toEqual([ADA, BEN]);
	});

	test("the board is kept for 30 seconds", async () => {
		const [entry] = missions as [PlaylistEntry];
		expect((await board()).rows).toEqual([]);
		database.seed("renown_run_sessions", [clearRow(ADA, entry, LATEST + 1)]);
		expect((await board()).rows).toEqual([]);
		setSystemTime(new Date(NOW + 31_000));
		expect((await board()).rows.map((row) => row.steamId)).toEqual([ADA]);
	});

	test("answers 503 while the runs cannot be read", async () => {
		downCollections.add("renown_run_sessions");
		const response = await request(PATH);
		expect(response.status).toBe(503);
	});
});
