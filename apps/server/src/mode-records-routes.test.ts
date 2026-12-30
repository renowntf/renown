import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { type ModeRecordsAnswer, parseModeRecords } from "@renown/game-data";

import {
	database,
	realFetch,
	request,
	resetRouteInvariants,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// Records > Modes: each mode's records, read from the run rows. Example data
// only: the mercs and runs below are made up.

useRenownRoutes();

const DAY = 24 * 60 * 60 * 1000;
const keptKey = testEnv.STEAM_API_KEY;
// Each test starts a few minutes after the last, past the 60 s keep.
let clock = Date.UTC(2026, 11, 15, 12);

async function read(path: string) {
	const response = await request(path);
	return {
		body: (await response.json()) as ModeRecordsAnswer,
		cache: response.headers.get("cache-control"),
		status: response.status,
	};
}

describe("GET /api/renown/mode-records", () => {
	beforeEach(() => {
		resetRouteInvariants();
		clock += 5 * 60 * 1000;
		setSystemTime(new Date(clock));
	});
	afterEach(() => {
		globalThis.fetch = realFetch;
		testEnv.STEAM_API_KEY = keptKey;
	});
	afterAll(() => setSystemTime());

	test("no runs: no mode", async () => {
		const answer = await read("/api/renown/mode-records");
		expect(answer.status).toBe(200);
		expect(answer.body).toEqual({ modes: [], span: "all" });
		expect(answer.cache).toContain("public");
	});

	test("a bad span is refused", async () => {
		expect((await request("/api/renown/mode-records?span=year")).status).toBe(
			400
		);
	});

	test("each mode's boards, and the week keeps only the last seven days", async () => {
		const now = new Date(clock);
		const old = new Date(clock - 30 * DAY);
		database.seed("renown_run_sessions", [
			{
				completed: true,
				displayName: "Ada",
				durationSeconds: 420,
				map: "mvm_decoy",
				playlistId: "raid",
				robots: 80,
				runId: "r1",
				serverId: "fra-1",
				steamId: "76561197960265729",
				syncedAt: old,
			},
			{
				displayName: "Ben",
				durationSeconds: 2400,
				map: "mvm_coaltown",
				playlistId: "expeditions",
				robots: 150,
				runId: "e1",
				serverId: "fra-2",
				steamId: "76561197960265730",
				syncedAt: now,
				wave: 14,
			},
		]);
		const all = await read("/api/renown/mode-records?span=all");
		expect(parseModeRecords(all.body)).toEqual(all.body);
		expect(
			all.body.modes.map((mode) => [
				mode.playlistId,
				mode.boards.map((board) => [board.stat, board.rows[0]?.value]),
			])
		).toEqual([
			[
				"raid",
				[
					["clear", 420],
					["robots", 80],
				],
			],
			[
				"expeditions",
				[
					["survived", 2400],
					["waves", 14],
					["robots", 150],
				],
			],
		]);
		const week = await read("/api/renown/mode-records?span=week");
		expect(week.body.span).toBe("week");
		expect(week.body.modes.map((mode) => mode.playlistId)).toEqual([
			"expeditions",
		]);
	});

	test("a merc shows by their Steam name, or the reported one when Steam fails", async () => {
		const run = {
			damage: 900,
			displayName: "Steam 265731",
			map: "mvm_decoy",
			playlistId: "raid",
			runId: "r2",
			serverId: "fra-1",
			steamId: "76561197960265731",
			syncedAt: new Date(clock),
		};
		const nameOn = async (path: string) =>
			(await read(path)).body.modes[0]?.boards[0]?.rows[0]?.squad[0]
				?.displayName;
		testEnv.STEAM_API_KEY = "0123456789abcdef0123456789abcdef";
		database.seed("renown_run_sessions", [run]);
		globalThis.fetch = (() =>
			Promise.reject(new Error("Steam is down"))) as unknown as typeof fetch;
		expect(await nameOn("/api/renown/mode-records?span=all")).toBe(
			"Steam 265731"
		);
		// A failed call is not tried again at once.
		setSystemTime(new Date(clock + 60_000));
		globalThis.fetch = (() =>
			Promise.resolve(
				Response.json({
					response: {
						players: [{ personaname: "Cleo", steamid: run.steamId }],
					},
				})
			)) as unknown as typeof fetch;
		expect(await nameOn("/api/renown/mode-records?span=week")).toBe("Cleo");
	});
});
