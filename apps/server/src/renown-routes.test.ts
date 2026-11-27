import { beforeEach, describe, expect, mock, test } from "bun:test";
import { z } from "zod";

import type { RenownSyncPayload } from "./renown-sync-schema";
import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";

type AuthSession = {
	user: {
		id: string;
		name: string;
		role?: "admin" | "member";
	};
};

type MiddlewareContext = {
	set(name: string, value: unknown): void;
};

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// Collections that reject every call, as MongoDB does during an outage.
// "*" stands for all of them.
const downCollections = new Set<string>();
const collectionReads = new Map<string, number>();

function createDownCollection() {
	const fail = async (): Promise<never> => {
		throw new Error("MongoDB is unavailable");
	};
	const cursor = { limit: () => cursor, sort: () => cursor, toArray: fail };
	return {
		createIndex: fail,
		find: () => cursor,
		findOne: fail,
		insertOne: fail,
		updateOne: fail,
	};
}
const syncToken = "renown-test-sync-token-012345678901234567890123";

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: {
		collection: (name: string) => {
			collectionReads.set(name, (collectionReads.get(name) ?? 0) + 1);
			return downCollections.has("*") || downCollections.has(name)
				? createDownCollection()
				: database.collection(name);
		},
	},
}));
const testEnv = {
	CORS_ORIGIN: "http://localhost:3000",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: "http://localhost:3000",
};
mock.module("@renown/env/server", () => ({ env: testEnv }));
mock.module("@renown/auth", () => ({
	auth: {
		api: {
			getSession: async () => authSession,
		},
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

const { default: app, invalidatePortalBootstrap } = await import("./index");

const modeSchema = z.enum(["rift", "expedition", "aot"]);
const activityResponseSchema = z
	.object({
		servers: z.array(
			z
				.object({
					connectAddress: z.string().nullable(),
					id: z.string(),
					label: z.string(),
					mapId: z.string(),
					maxPlayers: z.number(),
					members: z.array(
						z.object({ displayName: z.string(), status: z.string() }).strict()
					),
					mission: z.string(),
					mode: modeSchema,
					players: z.number(),
					playlistId: z.string().optional(),
					status: z.enum(["live", "starting", "quiet"]),
				})
				.strict()
		),
	})
	.strict();
const leaderboardResponseSchema = z
	.object({
		entries: z.array(
			z
				.object({
					displayName: z.string(),
					mapId: z.string(),
					mode: z.string(),
					rank: z.number(),
					unit: z.string(),
					value: z.number(),
				})
				.strict()
		),
		scope: z.enum(["wave", "mission", "season", "career"]),
	})
	.strict();

const defaultRun: NonNullable<RenownSyncPayload["run"]> = {
	completed: false,
	ducksEarned: 2,
	durationSeconds: 600,
	missionId: "mvm-rottenburg-mission-1",
	runId: "mvm-rottenburg-run-1",
	stars: 2,
	wave: 4,
	waveStars: [1, 1, 2, 2],
};

const defaultPayload: RenownSyncPayload = {
	contracts: [{ completed: false, id: "season-kill-feed", progress: 42 }],
	map: "mvm_rottenburg",
	mode: "rift",
	run: defaultRun,
	sequence: 1,
	serverId: "teufort-01",
	stats: { creditsCollected: 2200, kills: 42 },
	steamId: "76561198000000000",
	syncedAt: new Date().toISOString(),
	xp: {
		career: 26_250,
		careerGrade: "Freelance",
		careerLevel: 32,
		careerRank: 32,
		careerTier: 1,
		careerXpForLevel: 26_250,
		careerXpToNext: 27_500,
		season: 12_750,
		seasonGrade: "Civilian",
		seasonLevel: 18,
		seasonPassLevel: 18,
		seasonTier: 1,
		seasonXpForLevel: 12_750,
		seasonXpToNext: 13_500,
		spellShards: 96,
		teamSupport: 2840,
		weeklyBoostBank: 100_000,
		weeklyBoostConsumed: 0,
		weeklyBoostUnlocked: false,
		weeklyDailyStreak: 0,
		weeklyDailyStreakGoal: 3,
	},
};

function makePayload(
	overrides: Partial<RenownSyncPayload> = {}
): RenownSyncPayload {
	return {
		...defaultPayload,
		...overrides,
		contracts: overrides.contracts ?? defaultPayload.contracts,
		run: overrides.run === undefined ? defaultPayload.run : overrides.run,
		stats: overrides.stats ?? defaultPayload.stats,
		syncedAt: new Date().toISOString(),
		xp: { ...defaultPayload.xp, ...overrides.xp },
	};
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return app.request(new Request(`http://renown.test${path}`, init));
}

async function postJson(
	path: string,
	body: unknown,
	headers: Record<string, string> = {}
): Promise<Response> {
	return request(path, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json", ...headers },
		method: "POST",
	});
}

function findLeaderboardEntry(scope: string): FakeMongoDocument | undefined {
	return database
		.documents("renown_leaderboard_entries")
		.find((entry) => entry.scope === scope);
}

describe("Renown route invariants", () => {
	beforeEach(() => {
		database.clear();
		downCollections.clear();
		collectionReads.clear();
		authSession = null;
		testEnv.RENOWN_WEB_SPELL_PURCHASES = "off";
		invalidatePortalBootstrap();
	});

	test("serves one public bootstrap with live servers and ranked leaderboards and no session data", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		database.seed("renown_server_progress", [
			{
				map: "mvm_rottenburg",
				mode: "rift",
				serverId: "missions-01",
				steamId,
				syncedAt: new Date(),
				xp: { career: 26_250, careerLevel: 32, spellShards: 96 },
			},
		]);
		database.seed("renown_leaderboard_entries", [
			{
				displayName: "Slow merc",
				mapId: "mvm_rottenburg",
				mode: "rift",
				scope: "mission",
				unit: "seconds",
				updatedAt: new Date(Date.now() - 60_000),
				value: 900,
			},
			{
				displayName: "Fast merc",
				mapId: "mvm_rottenburg",
				mode: "rift",
				scope: "mission",
				unit: "seconds",
				updatedAt: new Date(),
				value: 300,
			},
			{
				displayName: "Low level",
				mapId: "global",
				mode: "global",
				scope: "career",
				unit: "level",
				updatedAt: new Date(Date.now() - 60_000),
				value: 4,
			},
			{
				displayName: "High level",
				mapId: "global",
				mode: "global",
				scope: "career",
				unit: "level",
				updatedAt: new Date(),
				value: 40,
			},
		]);
		authSession = { user: { id: "merc-1", name: "Signed-in merc" } };

		const response = await request("/api/renown/bootstrap");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const data = (await response.json()) as {
			generatedAt: string;
			snapshot: {
				activity: { id: string; players: number }[];
				leaderboards: Record<string, { displayName: string; rank: number }[]>;
				profile: { displayName: string; spellShards: number };
				progression: { careerLevel: number };
			};
		};
		expect(Number.isNaN(Date.parse(data.generatedAt))).toBe(false);
		expect(data.snapshot.activity).toEqual([
			expect.objectContaining({ id: "missions-01", players: 1 }),
		]);
		expect(
			data.snapshot.leaderboards.mission?.map((entry) => entry.displayName)
		).toEqual(["Fast merc", "Slow merc"]);
		expect(
			data.snapshot.leaderboards.career?.map((entry) => entry.displayName)
		).toEqual(["High level", "Low level"]);
		// The public payload never reflects the caller's own account.
		expect(data.snapshot.profile.displayName).not.toBe("Signed-in merc");
		expect(data.snapshot.profile.spellShards).not.toBe(96);
		expect(data.snapshot.progression.careerLevel).not.toBe(32);
	});

	test("keeps personal progression on a private endpoint that shared caches cannot store", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);

		const anonymous = await request("/api/renown/me");
		expect(anonymous.status).toBe(401);
		expect(anonymous.headers.get("cache-control")).toBe("private, no-store");

		const sync = await postJson("/api/renown/server-sync", makePayload(), {
			authorization: `Bearer ${syncToken}`,
		});
		expect(sync.status).toBe(202);
		authSession = { user: { id: "merc-1", name: "Real merc" } };

		const me = await request("/api/renown/me");
		expect(me.status).toBe(200);
		expect(me.headers.get("cache-control")).toBe("private, no-store");
		expect(await me.json()).toMatchObject({
			defaultStats: { creditsCollected: 2200, kills: 42 },
			profile: { displayName: "Real merc", spellShards: 96 },
			progression: { careerLevel: 32, seasonLevel: 18, spellShards: 96 },
		});

		const portal = await request("/api/renown/portal");
		expect(portal.status).toBe(200);
		expect(portal.headers.get("cache-control")).toBe("private, no-store");
		authSession = null;
		const publicPortal = await request("/api/renown/portal");
		expect(publicPortal.headers.get("cache-control")).toContain("public");
	});

	test("groups fresh activity heartbeats into one server session and ignores stale heartbeats", async () => {
		const fresh = new Date(Date.now() - 30_000);
		const stale = new Date(Date.now() - 181_000);
		database.seed("renown_server_progress", [
			{
				map: "mvm_rottenburg",
				mode: "rift",
				serverId: "missions-01",
				steamId: "76561198000000001",
				syncedAt: fresh,
			},
			{
				map: "mvm_rottenburg",
				mode: "rift",
				serverId: "missions-01",
				steamId: "76561198000000002",
				syncedAt: fresh,
			},
			{
				map: "mvm_mannworks",
				mode: "expedition",
				serverId: "expeditions-01",
				steamId: "76561198000000003",
				syncedAt: fresh,
			},
			{
				map: "mvm_coaltown",
				mode: "rift",
				serverId: "stale-01",
				steamId: "76561198000000004",
				syncedAt: stale,
			},
		]);

		const response = await request("/api/renown/activity");
		expect(response.status).toBe(200);
		const data = activityResponseSchema.parse(await response.json());

		expect(data.servers.map((server) => server.id)).toEqual([
			"missions-01",
			"expeditions-01",
		]);
		const missionSession = data.servers.find(
			(server) => server.id === "missions-01"
		);
		expect(missionSession).toMatchObject({
			mapId: "mvm_rottenburg",
			maxPlayers: 10,
			mode: "rift",
			players: 2,
			status: "live",
		});
		expect(missionSession?.members).toHaveLength(2);
		expect(data.servers.some((server) => server.id === "stale-01")).toBe(false);
	});

	test("stores a server heartbeat and exposes its live operation state", async () => {
		const syncedAt = new Date().toISOString();
		const heartbeat = {
			connectAddress: "expeditions.example.test:27015",
			label: "Expeditions · Chicago",
			map: "mvm_ghost_town",
			maxPlayers: 10,
			missionId: "caliginous-caper",
			mode: "expedition",
			players: 3,
			sequence: 1,
			serverId: "teufort-01",
			status: "live",
			syncedAt,
		};
		const accepted = await postJson("/api/renown/server-heartbeat", heartbeat, {
			authorization: `Bearer ${syncToken}`,
		});
		expect(accepted.status).toBe(202);

		const activityResponse = await request("/api/renown/activity");
		const activity = activityResponseSchema.parse(
			await activityResponse.json()
		);
		expect(activity.servers).toHaveLength(1);
		expect(activity.servers[0]).toMatchObject({
			connectAddress: heartbeat.connectAddress,
			label: heartbeat.label,
			mapId: heartbeat.map,
			maxPlayers: heartbeat.maxPlayers,
			mission: heartbeat.missionId,
			mode: heartbeat.mode,
			players: heartbeat.players,
			status: heartbeat.status,
		});

		const stale = await postJson(
			"/api/renown/server-heartbeat",
			{ ...heartbeat, sequence: 1 },
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(stale.status).toBe(409);
	});

	test("serves the public playlist schedule", async () => {
		const response = await request("/api/renown/playlists");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const data = (await response.json()) as {
			modifiers: { id: string }[];
			playlists: {
				current: { endsAt: string; entries: { mapId: string }[] };
				next: { startsAt: string };
				playlist: { id: string };
			}[];
		};
		expect(data.playlists.map((state) => state.playlist.id)).toEqual([
			"missions",
			"expeditions",
			"blitz",
			"elite",
		]);
		for (const state of data.playlists) {
			expect(state.current.entries.length).toBeGreaterThan(0);
			expect(state.next.startsAt).toBe(state.current.endsAt);
		}
		expect(data.modifiers.length).toBeGreaterThan(0);
	});

	test("tells a playlist server what to run now and what to load next", async () => {
		const schedule = (await (
			await request("/api/renown/playlists")
		).json()) as {
			playlists: {
				current: {
					entries: { mapId: string; popfile: string; startWave: number }[];
				};
				playlist: { id: string };
			}[];
		};
		const blitz = schedule.playlists.find(
			(state) => state.playlist.id === "blitz"
		);
		const first = blitz?.current.entries[0];
		const second = blitz?.current.entries[1];
		expect(first && second).toBeTruthy();

		const inWindow = await request(
			`/api/renown/playlists/blitz/server?map=${first?.mapId}&popfile=${first?.popfile}`
		);
		expect(inWindow.status).toBe(200);
		expect(inWindow.headers.get("cache-control")).toBe("no-store");
		const now = (await inWindow.json()) as Record<string, unknown> & {
			modifiers: string[];
			next: { mapId: string; popfile: string };
		};
		expect(now).toMatchObject({
			inWindow: true,
			mode: "rift",
			playlistId: "blitz",
			popfile: first?.popfile,
			startWave: first?.startWave,
		});
		expect(now.startWave).toBeGreaterThan(1);
		expect(now.modifiers).toHaveLength(1);
		expect(now.modifierCsv).toBe(now.modifiers.join(","));
		expect(now.next).toMatchObject({
			mapId: second?.mapId,
			popfile: second?.popfile,
		});
		expect(now.windowEndsInSeconds).toBeGreaterThan(0);
		expect(now.windowEndsInSeconds).toBeLessThanOrEqual(7200);

		const outside = (await (
			await request("/api/renown/playlists/blitz/server?map=pl_nowhere")
		).json()) as Record<string, unknown> & { next: { mapId: string } };
		expect(outside).toMatchObject({
			inWindow: false,
			popfile: null,
			startWave: 1,
		});
		expect(outside.next.mapId).toBe(first?.mapId as string);

		const expedition = (await (
			await request("/api/renown/playlists/expeditions/server")
		).json()) as { mode: string; next: { mode: string } };
		expect(expedition.next.mode).toBe("expedition");

		expect(
			(await request("/api/renown/playlists/deathmatch/server")).status
		).toBe(404);
		expect(
			(await request("/api/renown/playlists/blitz/server?map=../etc")).status
		).toBe(400);
	});

	test("hides playlists an admin turned off", async () => {
		database.seed("renown_game_config", [
			{ _id: "current", enabledPlaylistIds: ["missions"] },
		]);
		const data = (await (await request("/api/renown/playlists")).json()) as {
			playlists: { playlist: { id: string } }[];
		};
		expect(data.playlists.map((state) => state.playlist.id)).toEqual([
			"missions",
		]);
		expect((await request("/api/renown/playlists/blitz/server")).status).toBe(
			404
		);
	});

	test("records which playlist a server runs", async () => {
		const heartbeat = {
			connectAddress: "blitz.example.test:27015",
			label: "Blitz · Example",
			map: "mvm_decoy",
			maxPlayers: 6,
			missionId: "mvm_decoy_advanced",
			mode: "rift",
			players: 2,
			playlistId: "blitz",
			sequence: 1,
			serverId: "teufort-01",
			status: "live",
			syncedAt: new Date().toISOString(),
		};
		const accepted = await postJson("/api/renown/server-heartbeat", heartbeat, {
			authorization: `Bearer ${syncToken}`,
		});
		expect(accepted.status).toBe(202);
		const activity = activityResponseSchema.parse(
			await (await request("/api/renown/activity")).json()
		);
		expect(activity.servers[0]).toMatchObject({
			id: "teufort-01",
			playlistId: "blitz",
		});
		const rejected = await postJson(
			"/api/renown/server-heartbeat",
			{ ...heartbeat, playlistId: "deathmatch", sequence: 2 },
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(rejected.status).toBe(403);
	});

	test("keeps Blitz runs off the full-run leaderboards", async () => {
		const blitz = await postJson(
			"/api/renown/server-sync",
			makePayload({
				playlistId: "blitz",
				run: { ...defaultRun, completed: true, durationSeconds: 420, wave: 8 },
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(blitz.status).toBe(202);
		expect(findLeaderboardEntry("mission")).toBeUndefined();
		expect(findLeaderboardEntry("wave")).toBeUndefined();
		expect(database.documents("renown_run_sessions")[0]?.playlistId).toBe(
			"blitz"
		);
	});

	test("accepts a server ID from the multi-server allowlist", async () => {
		const heartbeat = {
			connectAddress: "expeditions.example.test:27015",
			label: "Expeditions · Chicago",
			map: "mvm_ghost_town",
			maxPlayers: 10,
			missionId: "caliginous-caper",
			mode: "expedition",
			players: 0,
			sequence: 1,
			serverId: "expeditions-01",
			status: "quiet",
			syncedAt: new Date().toISOString(),
		};

		const response = await postJson("/api/renown/server-heartbeat", heartbeat, {
			authorization: `Bearer ${syncToken}`,
		});

		expect(response.status).toBe(202);
	});

	test("allows a heartbeat sequence to reset after the previous one expires", async () => {
		database.seed("renown_server_heartbeats", [
			{
				sequence: 99,
				serverId: "teufort-01",
				syncedAt: new Date(Date.now() - 181_000),
			},
		]);

		const response = await postJson(
			"/api/renown/server-heartbeat",
			{
				connectAddress: "missions.example.test:27015",
				label: "Missions · Chicago",
				map: "mvm_ghost_town",
				maxPlayers: 10,
				missionId: "doe-drill",
				mode: "rift",
				players: 0,
				sequence: 1,
				serverId: "teufort-01",
				status: "quiet",
				syncedAt: new Date().toISOString(),
			},
			{ authorization: `Bearer ${syncToken}` }
		);

		expect(response.status).toBe(202);
	});

	test("scopes match MOTD records to the Steam account that completed them", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		database.seed("renown_run_sessions", [
			{
				completed: true,
				displayName: "Real merc",
				ducksEarned: 5,
				durationSeconds: 240,
				map: "mvm_rottenburg",
				missionId: "mvm-rottenburg-mission-1",
				mode: "rift",
				runId: "mvm-rottenburg-run-1",
				serverId: "teufort-01",
				stars: 5,
				stats: { creditsCollected: 4321, kills: 88 },
				steamId,
				syncedAt: new Date(),
				wave: 8,
				waveStars: [5, 5, 5, 5, 5, 5, 5, 5],
			},
		]);
		authSession = { user: { id: "merc-1", name: "Real merc" } };

		const match = await request("/api/renown/match?runId=mvm-rottenburg-run-1");
		expect(match.status).toBe(200);
		expect(await match.json()).toMatchObject({
			run: {
				displayName: "Real merc",
				stats: { creditsCollected: 4321, kills: 88 },
			},
			stats: { creditsCollected: 4321, kills: 88 },
		});

		authSession = null;
		const unauthenticated = await request(
			"/api/renown/match?runId=mvm-rottenburg-run-1"
		);
		expect(unauthenticated.status).toBe(401);
	});

	test("issues one-time portal and match MOTD tickets with the requested scope", async () => {
		const headers = { authorization: `Bearer ${syncToken}` };
		const portal = await postJson(
			"/api/renown/motd-ticket",
			{ serverId: "teufort-01", steamId: defaultPayload.steamId },
			headers
		);
		expect(portal.status).toBe(201);
		const match = await postJson(
			"/api/renown/motd-ticket",
			{
				purpose: "match",
				runId: "mvm-rottenburg-run-1",
				serverId: "teufort-01",
				steamId: defaultPayload.steamId,
			},
			headers
		);
		expect(match.status).toBe(201);
		expect(
			database
				.documents("renown_motd_tickets")
				.map((ticket) => ({ purpose: ticket.purpose, runId: ticket.runId }))
		).toEqual([
			{ purpose: "portal", runId: undefined },
			{ purpose: "match", runId: "mvm-rottenburg-run-1" },
		]);
	});

	test("rejects incomplete Mission runs and keeps the best wave and fastest session records", async () => {
		const incomplete = await postJson(
			"/api/renown/server-sync",
			makePayload({ run: { ...defaultRun, completed: true, wave: 7 } }),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(incomplete.status).toBe(400);
		expect(await incomplete.json()).toEqual({
			error: "A completed Mission must report all eight waves",
		});

		const firstCompletion = await postJson(
			"/api/renown/server-sync",
			makePayload({
				run: { ...defaultRun, completed: true, durationSeconds: 480, wave: 8 },
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(firstCompletion.status).toBe(202);

		const slowerCompletion = await postJson(
			"/api/renown/server-sync",
			makePayload({
				run: { ...defaultRun, completed: true, durationSeconds: 600, wave: 8 },
				sequence: 2,
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(slowerCompletion.status).toBe(202);

		const fasterCompletion = await postJson(
			"/api/renown/server-sync",
			makePayload({
				run: { ...defaultRun, completed: true, durationSeconds: 300, wave: 8 },
				sequence: 3,
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(fasterCompletion.status).toBe(202);

		const waveEntry = findLeaderboardEntry("wave");
		const missionEntry = findLeaderboardEntry("mission");
		expect(waveEntry).toMatchObject({ unit: "waves", value: 8 });
		expect(missionEntry).toMatchObject({ unit: "seconds", value: 300 });

		const leaderboardResponse = await request(
			"/api/renown/leaderboards?scope=mission&map=mvm_rottenburg&mode=rift"
		);
		expect(leaderboardResponse.status).toBe(200);
		const leaderboard = leaderboardResponseSchema.parse(
			await leaderboardResponse.json()
		);
		expect(leaderboard.entries).toHaveLength(1);
		expect(leaderboard.entries[0]).toEqual({
			displayName: "Steam 000000",
			mapId: "mvm_rottenburg",
			mode: "rift",
			rank: 1,
			unit: "seconds",
			value: 300,
		});
	});

	test("accepts a custom contract only after an admin configures its ID and target", async () => {
		const customContractId = "admin-protect-engineer";
		const customProgress = [
			{ completed: false, id: customContractId, progress: 3 },
		];
		const syncHeaders = { authorization: `Bearer ${syncToken}` };

		const beforeConfiguration = await postJson(
			"/api/renown/server-sync",
			makePayload({ contracts: customProgress, mode: "expedition" }),
			syncHeaders
		);
		expect(beforeConfiguration.status).toBe(400);
		expect(await beforeConfiguration.json()).toEqual({
			error: "Snapshot contains an unknown contract",
		});

		authSession = {
			user: { id: "admin-1", name: "Renown Admin", role: "admin" },
		};
		const configuration = await postJson("/api/renown/admin/config", {
			contracts: [
				{
					actorField: "userid",
					actorType: "userid",
					amountField: "",
					cadence: "season",
					displayName: "Protect the engineers",
					event: "player_death",
					filters: { objective: "protect-engineer" },
					id: customContractId,
					map: "mvm_rottenburg",
					mission: "protect-engineer",
					mode: "expedition",
					rewards: {
						badge: "",
						bonusXp: 0,
						cosmetic: "",
						title: "",
					},
					target: 10,
				},
			],
			mapContracts: { mvm_rottenburg: [customContractId] },
			season: {
				endDate: null,
				id: "season-0",
				label: "Season 0",
				number: 0,
				passLevels: 100,
				startDate: "2026-08-31",
			},
		});
		expect(configuration.status).toBe(202);
		expect(database.documents("renown_game_config")[0]).toMatchObject({
			operation: { dailyExpeditionCount: 2, maxPlayers: 10, minPlayers: 1 },
		});
		const loadedConfig = await request("/api/renown/admin/config");
		expect(loadedConfig.status).toBe(200);
		expect(await loadedConfig.json()).toMatchObject({
			seasonPassRewards: expect.arrayContaining([
				expect.objectContaining({ level: 1 }),
			]),
		});

		authSession = null;
		const accepted = await postJson(
			"/api/renown/server-sync",
			makePayload({ contracts: customProgress, mode: "expedition" }),
			syncHeaders
		);
		expect(accepted.status).toBe(202);
		expect(await accepted.json()).toEqual({ accepted: true, contracts: 1 });

		const storedProgress = database
			.documents("renown_server_progress")
			.find((entry) => entry.steamId === defaultPayload.steamId);
		expect(storedProgress?.contracts).toEqual(customProgress);

		const overTarget = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [{ completed: false, id: customContractId, progress: 11 }],
				mode: "expedition",
				sequence: 2,
			}),
			syncHeaders
		);
		expect(overTarget.status).toBe(400);
		expect(await overTarget.json()).toEqual({
			error: "Contract progress exceeds its goal",
		});
	});

	test("spends only the synced Spell Shard balance and records the weapon lane", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		database.seed("renown_server_progress", [
			{
				serverId: "missions-01",
				steamId,
				syncedAt: new Date(),
				xp: { spellShards: 96 },
			},
		]);
		authSession = { user: { id: "merc-1", name: "Merc" } };

		// Off by default: the answer production has always given, no write.
		const refused = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "primary",
		});
		expect(refused.status).toBe(503);
		expect(await refused.json()).toEqual({
			error: "Could not persist spell imprint",
		});
		expect(database.documents("renown_spell_loadouts")).toHaveLength(0);

		testEnv.RENOWN_WEB_SPELL_PURCHASES = "on";
		const purchase = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "primary",
		});
		expect(purchase.status).toBe(202);
		expect(await purchase.json()).toMatchObject({
			itemId: "spell-fireball",
			slot: "primary",
			spellShards: 56,
		});
		expect(database.documents("renown_spell_loadouts")[0]).toMatchObject({
			_id: steamId,
			ownedSpellItems: ["spell-fireball"],
			spellShards: 56,
			weaponSpells: { primary: "spell: fireball" },
		});
		const playerConfig = await request(
			`/api/renown/player-config?serverId=teufort-01&steamId=${steamId}`,
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(playerConfig.status).toBe(200);
		expect(await playerConfig.json()).toMatchObject({
			ownedSpellItems: ["spell-fireball"],
			spellShards: 56,
			weaponSpells: { primary: "spell: fireball" },
		});
		const profile = await request("/api/renown/profile");
		expect(profile.status).toBe(200);
		expect(await profile.json()).toMatchObject({
			ownedSpellItems: ["spell-fireball"],
			spellShards: 56,
		});

		const duplicate = await postJson("/api/renown/spell-shop/purchase", {
			itemId: "spell-fireball",
			slot: "secondary",
		});
		expect(duplicate.status).toBe(409);
	});

	test("answers 503, not a crash, when a stored document breaks the code that reads it", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("renown_spell_loadouts", [
			{ _id: steamId, ownedSpellItems: "not a list" },
		]);

		const response = await request(
			`/api/renown/player-config?serverId=teufort-01&steamId=${steamId}`,
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({
			error: "Could not read player config",
		});
	});

	test("keeps the public pages answering with defaults while the database is down", async () => {
		downCollections.add("*");

		const bootstrap = await request("/api/renown/bootstrap");
		expect(bootstrap.status).toBe(200);
		const payload = (await bootstrap.json()) as {
			snapshot: {
				activity: unknown[];
				leaderboards: Record<string, unknown[]>;
			};
		};
		expect(payload.snapshot.activity).toEqual([]);
		expect(Object.keys(payload.snapshot.leaderboards).sort()).toEqual([
			"career",
			"mission",
			"season",
			"wave",
		]);

		for (const path of [
			"/api/renown/playlists",
			"/api/renown/leaderboards?scope=wave",
			"/api/renown/portal",
			"/api/renown/runs",
		]) {
			expect((await request(path)).status).toBe(200);
		}
		const activity = await request("/api/renown/activity");
		expect(await activity.json()).toEqual({ servers: [] });

		authSession = { user: { id: "merc-1", name: "Merc One" } };
		const me = await request("/api/renown/me");
		expect(me.status).toBe(200);
		const profile = await request("/api/renown/profile");
		expect(profile.status).toBe(200);
		expect(await profile.json()).toMatchObject({ displayName: "Merc One" });
	});

	test("answers 503 with the message of the endpoint when a write cannot reach the database", async () => {
		downCollections.add("*");
		const gameServer = { authorization: `Bearer ${syncToken}` };

		const heartbeat = await postJson(
			"/api/renown/server-heartbeat",
			{
				connectAddress: "203.0.113.10:27015",
				label: "Missions 01",
				map: "mvm_rottenburg",
				maxPlayers: 10,
				missionId: "mvm-rottenburg-mission-1",
				mode: "rift",
				players: 3,
				sequence: 1,
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date().toISOString(),
			},
			gameServer
		);
		expect(heartbeat.status).toBe(503);
		expect(await heartbeat.json()).toEqual({
			error: "Could not persist heartbeat",
		});

		const sync = await postJson(
			"/api/renown/server-sync",
			makePayload(),
			gameServer
		);
		expect(sync.status).toBe(503);
		expect(await sync.json()).toEqual({
			error: "Could not persist sync payload",
		});

		const ticket = await postJson(
			"/api/renown/motd-ticket",
			{ serverId: "teufort-01", steamId: defaultPayload.steamId },
			gameServer
		);
		expect(ticket.status).toBe(503);
		expect(await ticket.json()).toEqual({
			error: "Could not create MOTD ticket",
		});

		const playerConfig = await request(
			`/api/renown/player-config?serverId=teufort-01&steamId=${defaultPayload.steamId}`,
			{ headers: gameServer }
		);
		expect(playerConfig.status).toBe(503);

		authSession = { user: { id: "merc-1", name: "Merc One" } };
		const layout = await postJson("/api/renown/profile", {
			badges: [],
			statDisplays: [],
		});
		expect(layout.status).toBe(503);
		expect(await layout.json()).toEqual({
			error: "Could not save profile layout",
		});

		authSession = { user: { id: "admin-1", name: "Admin", role: "admin" } };
		const config = await postJson("/api/renown/admin/config", {});
		expect(config.status).toBe(503);
		expect(await config.json()).toEqual({
			error: "Could not persist admin configuration",
		});
	});

	test("reports a database failure no handler recovers from as a server error", async () => {
		database.seed("account", [
			{
				accountId: defaultPayload.steamId,
				providerId: "steam",
				userId: "merc-1",
			},
		]);
		downCollections.add("renown_server_progress");
		authSession = { user: { id: "merc-1", name: "Merc One" } };

		const portal = await request("/api/renown/portal");
		expect(portal.status).toBe(500);

		const match = await request("/api/renown/match?runId=run-1");
		expect(match.status).toBe(404);
		database.seed("renown_run_sessions", [
			{ runId: "run-1", steamId: defaultPayload.steamId },
		]);
		const unreadable = await request("/api/renown/match?runId=run-1");
		expect(unreadable.status).toBe(503);
		expect(await unreadable.json()).toEqual({
			error: "Could not read match record",
		});
	});

	test("builds the public bootstrap once for a burst of visitors and again after a write", async () => {
		const burst = await Promise.all(
			Array.from({ length: 25 }, () => request("/api/renown/bootstrap"))
		);
		expect(burst.every((response) => response.status === 200)).toBe(true);
		expect(collectionReads.get("renown_game_config")).toBe(1);

		await request("/api/renown/bootstrap");
		expect(collectionReads.get("renown_game_config")).toBe(1);

		authSession = { user: { id: "admin-1", name: "Admin", role: "admin" } };
		const saved = await postJson("/api/renown/admin/config", {});
		expect(saved.status).toBe(202);
		collectionReads.clear();
		await request("/api/renown/bootstrap");
		expect(collectionReads.get("renown_game_config")).toBe(1);
	});

	test("refuses a game server without the sync token or outside the allow-list", async () => {
		const refused: Record<string, string>[] = [
			{},
			{ authorization: "Bearer wrong-token-0123456789012345678901234567890" },
			{ authorization: syncToken },
			{ authorization: `bearer ${syncToken}` },
			{ authorization: `Bearer ${syncToken}x` },
		];
		for (const headers of refused) {
			const response = await request(
				"/api/renown/server-config?serverId=teufort-01",
				{ headers }
			);
			expect(response.status).toBe(503);
		}

		const unknown = await request(
			"/api/renown/server-config?serverId=intruder-01",
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(unknown.status).toBe(403);

		for (const serverId of ["teufort-01", "expeditions-01"]) {
			const known = await request(
				`/api/renown/server-config?serverId=${serverId}`,
				{ headers: { authorization: `Bearer ${syncToken}` } }
			);
			expect(known.status).toBe(200);
		}
	});
});
