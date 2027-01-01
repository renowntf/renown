import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import {
	LIVE_RADAR_EVENT,
	MVM_MISSIONS,
	parseLiveRadar,
	watchMatchApiPath,
} from "@renown/game-data";

import { type BusEvent, eventBus } from "./events";
import {
	database,
	downCollections,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { clearRadars, RADAR_KEEP_MS, radarOf } from "./routes/live-radar";

useRenownRoutes();

// The objective on the live radar: Attack on Teufort's payload cart, its
// track and checkpoints, and Renown's own goals. Example data only.

describe("Live radar objective", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	const path = "/api/renown/server-live/radar";
	const serverId = "expeditions-01";
	const mapId = "pl_upward";
	const track = [
		{ x: -2000, y: 400 },
		{ x: -1200, y: 400 },
		{ x: 300, y: 1200 },
	];
	const points = [
		{ index: 0, owner: "blu", x: -1200, y: 400 },
		{ index: 1, owner: "none", x: 300, y: 1200 },
	];

	function radar(overrides: Record<string, unknown> = {}) {
		return {
			map: mapId,
			players: [
				{ alive: true, classId: "soldier", uid: 3, x: 1, y: 2, yaw: 0 },
			],
			robots: [],
			serverId,
			...overrides,
		};
	}

	function follow(): { events: BusEvent[]; stop: () => void } {
		const events: BusEvent[] = [];
		const subscription = eventBus().subscribe([`live:${serverId}`], (event) => {
			events.push(event);
		});
		return { events, stop: () => subscription.unsubscribe() };
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		clearRadars();
	});

	test("takes the cart, the track and the checkpoints of a payload map", async () => {
		const { events, stop } = follow();
		try {
			const answer = await postJson(
				path,
				radar({
					cart: { progress: 420, pushers: 2, x: -900, y: 500 },
					objective: "payload",
					points,
					track,
				}),
				headers
			);
			expect(answer.status).toBe(200);
			const sent = parseLiveRadar(events[0]?.data);
			expect(events[0]?.type).toBe(LIVE_RADAR_EVENT);
			expect(sent?.objective).toBe("payload");
			expect(sent?.cart).toEqual({
				progress: 0.42,
				pushers: 2,
				x: -900,
				y: 500,
			});
			expect(sent?.track).toEqual(track);
			expect(sent?.points).toEqual([
				{ index: 0, owner: "blu", x: -1200, y: 400 },
				{ index: 1, owner: null, x: 300, y: 1200 },
			]);
		} finally {
			stop();
		}
	});

	test("keeps the track and the points of the map on every later frame", async () => {
		await postJson(
			path,
			radar({ objective: "payload", points, track }),
			headers
		);
		await postJson(
			path,
			radar({
				cart: { progress: 500, x: -800, y: 500 },
				objective: "payload",
			}),
			headers
		);
		const shown = radarOf(serverId, mapId, Date.now());
		expect(shown?.track).toEqual(track);
		expect(shown?.points?.length).toBe(2);
		expect(shown?.cart?.progress).toBe(0.5);
		// A point that changes hands comes again, and replaces the kept ones.
		await postJson(
			path,
			radar({
				objective: "payload",
				points: [{ index: 0, owner: "blu", x: -1200, y: 400 }],
			}),
			headers
		);
		expect(radarOf(serverId, mapId, Date.now())?.points).toEqual([
			{ index: 0, owner: "blu", x: -1200, y: 400 },
		]);
		// Another map starts with nothing kept.
		await postJson(
			path,
			radar({ map: "cp_foundry", objective: "points" }),
			headers
		);
		const foundry = radarOf(serverId, "cp_foundry", Date.now());
		expect(foundry?.objective).toBe("points");
		expect(foundry?.track).toBeUndefined();
		expect(foundry?.points).toBeUndefined();
	});

	test("takes Renown's goals", async () => {
		await postJson(
			path,
			radar({
				goals: [
					{ health: 80, kind: "civilian", maxHealth: 125, x: 10, y: 20 },
					{ kind: "drop", progress: 250, x: 900, y: 20 },
					{ kind: "raid", label: "B", progress: 600, x: 50, y: 50 },
					{ kind: "extract", x: -40, y: 70 },
				],
			}),
			headers
		);
		expect(radarOf(serverId, mapId, Date.now())?.goals).toEqual([
			{ health: 80, kind: "civilian", maxHealth: 125, x: 10, y: 20 },
			{ kind: "drop", progress: 0.25, x: 900, y: 20 },
			{ kind: "raid", label: "B", progress: 0.6, x: 50, y: 50 },
			{ kind: "extract", x: -40, y: 70 },
		]);
	});

	test("refuses an objective it does not know", async () => {
		const refused = [
			{ objective: "bomb" },
			{ cart: { progress: 1001, x: 0, y: 0 } },
			{ track: [{ x: 0, y: 0 }] },
			{ points: [{ index: 8, owner: "red", x: 0, y: 0 }] },
			{ points: [{ index: 0, owner: "green", x: 0, y: 0 }] },
			{ goals: [{ kind: "bomb", x: 0, y: 0 }] },
			{ goals: [{ kind: "raid", label: "AB", x: 0, y: 0 }] },
			{ cart: { progress: 10, speed: 3, x: 0, y: 0 } },
		];
		const answers = await Promise.all(
			refused.map((overrides) => postJson(path, radar(overrides), headers))
		);
		expect(answers.map((answer) => answer.status)).toEqual(
			refused.map(() => 400)
		);
	});

	test("a report from an older game server has no objective", async () => {
		await postJson(path, radar(), headers);
		const shown = radarOf(serverId, mapId, Date.now());
		expect(shown).not.toBeNull();
		for (const field of ["cart", "goals", "objective", "points", "track"]) {
			expect(shown && field in shown).toBe(false);
		}
	});

	test("a full payload report fits the body limit", async () => {
		const players = Array.from({ length: 32 }, (_, index) => ({
			alive: true,
			classId: "heavy",
			health: 300,
			maxHealth: 300,
			team: "red",
			uid: index + 1,
			x: -30_000 + index,
			y: 30_000 - index,
			yaw: -180,
		}));
		const robots = Array.from({ length: 40 }, (_, index) => ({
			classId: "heavy",
			giant: true,
			health: 5000,
			icon: "heavy_champ",
			maxHealth: 5000,
			uid: index + 100,
			x: -30_000 + index,
			y: 30_000 - index,
			yaw: -180,
		}));
		const longTrack = Array.from({ length: 64 }, (_, index) => ({
			x: -30_000 + index,
			y: 30_000 - index,
		}));
		const allPoints = Array.from({ length: 8 }, (_, index) => ({
			index,
			owner: "none",
			x: -30_000,
			y: 30_000,
		}));
		const answer = await postJson(
			path,
			radar({
				cart: { progress: 999, pushers: 9, x: -30_000, y: 30_000 },
				objective: "payload",
				players,
				points: allPoints,
				robots,
				track: longTrack,
			}),
			headers
		);
		expect(answer.status).toBe(200);
	});
});

// A game server sends its radar only when something moved, and its live
// report every few seconds. Example data only.

describe("Live radar of a match where nobody moves", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	const serverId = "expeditions-01";
	const mapId = MVM_MISSIONS[0]?.mapId ?? "mvm_mannworks";
	const start = Date.now();

	/** The live report some seconds in. Says whether to send the radar. */
	async function report(seconds: number, players = 1): Promise<boolean> {
		const now = start + seconds * 1000;
		setSystemTime(new Date(now));
		const merc = {
			alive: true,
			bot: false,
			classId: "medic",
			credits: 0,
			damage: 0,
			healing: 0,
			name: "Merc 3",
			steamId: "76561198000000041",
			support: 0,
			tankDamage: 0,
			uid: 3,
		};
		const answer = await postJson(
			"/api/renown/server-live",
			{
				connectAddress: "203.0.113.10:27015",
				ducksEarned: 0,
				label: "Expeditions 01",
				map: mapId,
				maxPlayers: 6,
				missionId: MVM_MISSIONS[0]?.id ?? "",
				mode: "rift",
				phase: "setup",
				players: players > 0 ? [merc] : [],
				runId: "run-1",
				serverId,
				startedAt: new Date(start - 60_000).toISOString(),
				syncedAt: new Date(now).toISOString(),
				wave: 1,
				waveStars: [],
			},
			headers
		);
		expect(answer.status).toBe(202);
		return ((await answer.json()) as { radar: boolean }).radar;
	}

	async function sendRadar(): Promise<void> {
		const answer = await postJson(
			"/api/renown/server-live/radar",
			{
				hatch: { x: -900, y: 1200 },
				map: mapId,
				players: [
					{ alive: true, classId: "medic", uid: 3, x: 512, y: 40, yaw: 0 },
				],
				serverId,
			},
			headers
		);
		expect(answer.status).toBe(200);
	}

	/** The radar somebody gets who opens the watch page now. */
	async function firstView() {
		const answer = await request(watchMatchApiPath(serverId));
		const body = (await answer.json()) as { match: { radar?: unknown } | null };
		expect(body.match).not.toBeNull();
		return parseLiveRadar(body.match?.radar);
	}

	const watch = () =>
		eventBus().subscribe([`watch:${serverId}`], () => undefined);

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		clearRadars();
	});

	afterEach(() => {
		setSystemTime();
	});

	test("a new viewer still gets the last radar while somebody watches", async () => {
		const keep = RADAR_KEEP_MS / 1000;
		await report(0);
		const viewer = watch();
		try {
			expect(await report(5)).toBe(true);
			await sendRadar();
			for (const seconds of [keep / 2, keep, keep * 1.5, keep * 2]) {
				// biome-ignore lint/performance/noAwaitInLoops: each report follows the last
				expect(await report(seconds)).toBe(true);
			}
			expect((await firstView())?.players[0]?.x).toBe(512);
		} finally {
			viewer.unsubscribe();
		}
		// Nobody watches: the server sends no moves, so the radar grows old.
		expect(await report(keep * 2.5)).toBe(false);
		expect(await report(keep * 3 + 1)).toBe(false);
		expect(await firstView()).toBeNull();
	});

	test("an empty server is told to start its radar over, even while watched", async () => {
		await report(0);
		const viewer = watch();
		try {
			expect(await report(5)).toBe(true);
			expect(await report(10, 0)).toBe(false);
			expect(await report(15)).toBe(true);
		} finally {
			viewer.unsubscribe();
		}
	});
});
