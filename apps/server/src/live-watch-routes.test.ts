import { beforeEach, describe, expect, test } from "bun:test";
import {
	MVM_MISSIONS,
	parseLiveRadar,
	parseWatchList,
	WATCH_LIST_TOPIC,
} from "@renown/game-data";

import {
	database,
	downCollections,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { eventBus } from "./events";
import { clearRadars } from "./routes/live-radar";

useRenownRoutes();

// The public watch page: the running public matches, one of them for
// anyone, and the last finished ones. Example data only.

describe("Watch page answers", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	const mission = (() => {
		const [first] = MVM_MISSIONS;
		if (!first) {
			throw new Error("The mission list is empty");
		}
		return first;
	})();
	const steamA = "76561198000000041";
	const steamB = "76561198000000042";

	function merc(uid: number, steamId: string, bot = false, ping?: number) {
		return {
			alive: true,
			bot,
			classId: "soldier",
			contracts: [{ id: "not-a-real-contract", progress: 3, startProgress: 0 }],
			credits: 100,
			damage: 900,
			healing: 0,
			name: bot ? "Bot Soldier" : `Merc ${uid}`,
			...(ping === undefined ? {} : { ping }),
			...(bot ? {} : { steamId }),
			support: 0,
			tankDamage: 0,
			uid,
			xpEarned: 300,
		};
	}

	function report(serverId: string, players: ReturnType<typeof merc>[]) {
		return {
			connectAddress: "203.0.113.10:27015",
			ducksEarned: 1,
			label: `Server ${serverId}`,
			map: mission.mapId,
			maxPlayers: 6,
			missionId: mission.id,
			mode: "rift",
			phase: "wave",
			players,
			runId: `run-${serverId}`,
			serverId,
			startedAt: new Date(Date.now() - 60_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 2,
			waveStars: [3],
		};
	}

	async function list() {
		const response = await request("/api/renown/watch");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("public, max-age=2");
		const text = await response.text();
		return { answer: parseWatchList(JSON.parse(text)), text };
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		clearRadars();
	});

	test("lists running public matches, fullest first, never a private or bot-only one", async () => {
		database.seed("renown_server_access", [
			{ _id: "expeditions-02", allow: [steamB], private: true },
		]);
		await postJson(
			"/api/renown/server-live",
			report("expeditions-01", [merc(3, steamA), merc(9, "", true)]),
			headers
		);
		await postJson(
			"/api/renown/server-live",
			report("expeditions-02", [merc(4, steamB)]),
			headers
		);
		// A server with only bots on it has no match for the website.
		await postJson(
			"/api/renown/server-live",
			report("expeditions-03", [merc(5, "", true)]),
			headers
		);
		const { answer, text } = await list();
		// The API's clock, for a device whose own is off.
		expect(Math.abs(answer?.skewMs ?? Number.NaN)).toBeLessThan(5000);
		expect(answer?.matches).toEqual([
			{
				difficulty: mission.difficulty ?? null,
				mapId: mission.mapId,
				maxPlayers: 6,
				missionTitle: mission.name,
				mode: "rift",
				phase: "wave",
				// An older plugin sends no play time.
				playedSeconds: null,
				players: 1,
				playlistId: null,
				serverId: "expeditions-01",
				serverLabel: "Server expeditions-01",
				startedAt: expect.any(String),
				updatedAt: expect.any(String),
				wave: 2,
				waves: null,
			},
		]);
		expect(text).not.toContain(steamA);
		expect(text).not.toContain(steamB);
		expect(text).not.toContain("203.0.113.10");
	});

	test("offers the last finished public runs, with a report link only for a timed run", async () => {
		const syncedAt = new Date(Date.now() - 3_600_000);
		database.seed("renown_run_sessions", [
			{
				completed: true,
				map: mission.mapId,
				missionId: mission.id,
				mode: "rift",
				runId: "r1",
				serverId: "expeditions-01",
				steamId: steamA,
				syncedAt,
				wave: 7,
			},
			{
				completed: false,
				map: mission.mapId,
				missionId: mission.id,
				mode: "rift",
				runId: "r1",
				serverId: "expeditions-01",
				steamId: steamB,
				syncedAt: new Date(syncedAt.getTime() - 1000),
				wave: 6,
			},
			{
				map: mission.mapId,
				missionId: mission.id,
				mode: "expedition",
				runId: "r2",
				serverId: "expeditions-02",
				steamId: steamB,
				syncedAt: new Date(syncedAt.getTime() - 60_000),
				wave: 3,
			},
			{
				map: mission.mapId,
				missionId: mission.id,
				mode: "rift",
				runId: "r3",
				serverId: "private-01",
				steamId: steamA,
				syncedAt,
				wave: 9,
			},
		]);
		database.seed("renown_server_access", [
			{ _id: "private-01", allow: [steamA], private: true },
		]);
		database.seed("renown_timed_runs", [{ _id: "expeditions-01:r1" }]);
		database.seed("renown_timer_pbs", [
			{ _id: "pb-1", runId: "expeditions-01:r1" },
		]);
		const { answer, text } = await list();
		expect(answer?.matches).toEqual([]);
		expect(answer?.recent).toEqual([
			{
				completed: true,
				endedAt: syncedAt.toISOString(),
				id: "expeditions-01:r1",
				mapId: mission.mapId,
				missionTitle: mission.name,
				mode: "rift",
				players: 2,
				runPath: "/records/run/expeditions-01%3Ar1",
				wave: 7,
			},
			{
				completed: false,
				endedAt: new Date(syncedAt.getTime() - 60_000).toISOString(),
				id: "expeditions-02:r2",
				mapId: mission.mapId,
				// An Expedition runs a map: the map names it (#110).
				missionTitle: "",
				mode: "expedition",
				players: 1,
				runPath: null,
				wave: 3,
			},
		]);
		expect(text).not.toContain(steamA);
		expect(text).not.toContain(steamB);
	});

	/** One merc's row of a finished run. */
	function ranRow(runId: string, minutesAgo: number, over: object = {}) {
		return {
			map: mission.mapId,
			missionId: mission.id,
			mode: "rift",
			runId,
			serverId: "expeditions-01",
			steamId: steamA,
			syncedAt: new Date(Date.now() - minutesAgo * 60_000),
			wave: 2,
			...over,
		};
	}

	async function recentIds() {
		return (await list()).answer?.recent.map((run) => run.id);
	}

	test("a match still live is not a finished one; an earlier one on that server is", async () => {
		await postJson(
			"/api/renown/server-live",
			report("expeditions-01", [merc(3, steamA)]),
			headers
		);
		database.seed("renown_run_sessions", [
			ranRow("run-expeditions-01", 1),
			ranRow("run-before", 30),
			ranRow("run-elsewhere", 40, { serverId: "expeditions-02" }),
		]);
		expect(await recentIds()).toEqual([
			"expeditions-01:run-before",
			"expeditions-02:run-elsewhere",
		]);
		// The server went quiet: its last match is over.
		database.clear();
		database.seed("renown_live_matches", [
			{
				_id: "expeditions-01",
				players: [],
				runId: "run-expeditions-01",
				startedAt: new Date(Date.now() - 900_000).toISOString(),
				syncedAt: new Date(Date.now() - 300_000),
			},
		]);
		database.seed("renown_run_sessions", [ranRow("run-expeditions-01", 5)]);
		expect(await recentIds()).toEqual(["expeditions-01:run-expeditions-01"]);
	});

	test("a session of a running Expedition is still live, one before it is not", async () => {
		const map = mission.mapId;
		await postJson(
			"/api/renown/server-live",
			{
				...report("expeditions-01", [merc(3, steamA)]),
				mode: "expedition",
				runId: `${map}-1764547200`,
			},
			headers
		);
		database.seed("renown_run_sessions", [
			ranRow(`${map}-s1764547260`, 1, { mode: "expedition" }),
			ranRow(`${map}-s1764540000`, 90, { mode: "expedition" }),
		]);
		expect(await recentIds()).toEqual([`expeditions-01:${map}-s1764540000`]);
	});

	test("the sessions of one Expedition are one match, the one before it another", async () => {
		const map = mission.mapId;
		/** A session from and to so many minutes ago. */
		const session = (from: number, to: number, steamId: string) => {
			const start = Math.floor((Date.now() - from * 60_000) / 1000);
			return ranRow(`${map}-s${start}`, to, { mode: "expedition", steamId });
		};
		const rows = [
			session(60, 10, steamA),
			// Joined later, left earlier.
			session(40, 20, steamB),
			// The Expedition before, on the same server.
			session(90, 61, steamA),
		];
		database.seed("renown_run_sessions", rows);
		const recent = (await list()).answer?.recent ?? [];
		expect(recent.map((run) => [run.id, run.players])).toEqual([
			[`expeditions-01:${rows[0]?.runId}`, 2],
			[`expeditions-01:${rows[2]?.runId}`, 1],
		]);
	});

	test("a live match that names no run hides only what was synced since it began", async () => {
		await postJson(
			"/api/renown/server-live",
			{ ...report("expeditions-01", [merc(3, steamA)]), runId: "" },
			headers
		);
		database.seed("renown_run_sessions", [
			ranRow("run-now", 0),
			ranRow("run-before", 30),
		]);
		expect(await recentIds()).toEqual(["expeditions-01:run-before"]);
	});

	test("a row marked private stays out of the finished matches", async () => {
		database.seed("renown_run_sessions", [
			ranRow("run-marked", 10, { private: true }),
			ranRow("run-open", 20),
		]);
		expect(await recentIds()).toEqual(["expeditions-01:run-open"]);
	});

	test("an outage answers an empty list, never an error", async () => {
		downCollections.add("*");
		const { answer } = await list();
		expect(answer).toMatchObject({ matches: [], recent: [] });
	});

	test("one public match for anyone: no contracts, XP, haul, ping or join address, real-time radar", async () => {
		await postJson(
			"/api/renown/server-live",
			report("expeditions-01", [
				merc(3, steamA, false, 48),
				merc(4, steamB, false, 212),
			]),
			headers
		);
		await postJson(
			"/api/renown/server-live/radar",
			{
				map: mission.mapId,
				players: [
					{ alive: true, classId: "soldier", uid: 3, x: 12, y: 34, yaw: 0 },
				],
				serverId: "expeditions-01",
			},
			headers
		);
		const read = async () => {
			const response = await request("/api/renown/watch/expeditions-01");
			expect(response.status).toBe(200);
			const text = await response.text();
			return {
				match: (JSON.parse(text) as { match: Record<string, unknown> | null })
					.match,
				text,
			};
		};
		const { match, text } = await read();
		expect(match).not.toBeNull();
		expect(match?.connectAddress).toBeNull();
		expect(match?.contracts).toEqual([]);
		expect(match?.xpEarned).toBe(0);
		expect(match?.haul).toBe(0);
		// The API's clock, for a device whose own is off.
		expect(
			Math.abs(Date.now() - Date.parse(String(match?.serverTime)))
		).toBeLessThan(5000);
		const players = match?.players as {
			displayName: string;
			isYou: boolean;
			ping: number | null;
		}[];
		expect(players.map((player) => player.displayName)).toEqual([
			"Merc 3",
			"Merc 4",
		]);
		expect(players.every((player) => !player.isYou)).toBe(true);
		// A ping tells roughly how far a named merc lives from the server.
		expect(players.map((player) => player.ping)).toEqual([null, null]);
		expect(text).not.toContain(steamA);
		expect(text).not.toContain("203.0.113.10");
		// The radar is included right away in real time.
		const live = parseLiveRadar(match?.radar);
		expect(live?.players[0]?.x).toBe(12);
	});

	test("a late word that the server is empty does not end a newer match", async () => {
		const serverId = "expeditions-01";
		const post = (secondsAgo: number, players: ReturnType<typeof merc>[]) =>
			postJson(
				"/api/renown/server-live",
				{
					...report(serverId, players),
					syncedAt: new Date(Date.now() - secondsAgo * 1000).toISOString(),
				},
				headers
			);
		expect((await post(5, [merc(3, steamA)])).status).toBe(202);
		expect((await post(20, [])).status).toBe(409);
		expect((await list()).answer?.matches).toHaveLength(1);
		expect((await post(0, [])).status).toBe(202);
		expect((await list()).answer?.matches).toHaveLength(0);
	});

	test("the pages hear of a new run on the same map, and of nothing twice", async () => {
		const serverId = "expeditions-01";
		const heard: unknown[] = [];
		const ears = eventBus().subscribe([WATCH_LIST_TOPIC], (event) =>
			heard.push(event.data)
		);
		const post = (runId: string) =>
			postJson(
				"/api/renown/server-live",
				{ ...report(serverId, [merc(3, steamA)]), runId },
				headers
			);
		await post("run-one");
		await post("run-one");
		expect(heard).toHaveLength(1);
		await post("run-two");
		expect(heard).toHaveLength(2);
		// Closed to the public: it leaves the list once, and says no more.
		database.seed("renown_server_access", [
			{ _id: serverId, allow: [steamA], private: true },
		]);
		await post("run-three");
		expect(heard).toHaveLength(3);
		await post("run-four");
		expect(heard).toHaveLength(3);
		ears.unsubscribe();
	});

	test("bots on a server make no room for more mercs", async () => {
		const bots = Array.from({ length: 8 }, (_, index) =>
			merc(10 + index, "", true)
		);
		await postJson(
			"/api/renown/server-live",
			report("expeditions-01", [merc(3, steamA), ...bots]),
			headers
		);
		const response = await request("/api/renown/watch/expeditions-01");
		const { match } = (await response.json()) as {
			match: { maxPlayers: number };
		};
		expect(match.maxPlayers).toBe(6);
	});

	test("a private, missing or ended match answers no match; a bad id is refused", async () => {
		database.seed("renown_server_access", [
			{ _id: "expeditions-02", allow: [steamB], private: true },
		]);
		await postJson(
			"/api/renown/server-live",
			report("expeditions-02", [merc(4, steamB)]),
			headers
		);
		for (const serverId of ["expeditions-02", "expeditions-09"]) {
			// biome-ignore lint/performance/noAwaitInLoops: one server at a time
			const response = await request(`/api/renown/watch/${serverId}`);
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ match: null });
		}
		expect((await request("/api/renown/watch/Not%20A%20Server")).status).toBe(
			400
		);
	});
});
