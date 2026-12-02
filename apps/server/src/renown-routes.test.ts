import {
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import {
	CONTRACTS,
	DEFAULT_ADMIN_CONFIG,
	MVM_MISSIONS,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	workshopMissionContractId,
} from "@renown/game-data";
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
		deleteOne: fail,
		find: () => cursor,
		findOne: fail,
		insertOne: fail,
		updateOne: fail,
	};
}
const syncToken = "renown-test-sync-token-012345678901234567890123";
const alchemyKey = "agc_example_key_0123456789";
const realFetch = globalThis.fetch;
let alchemyOrigins = 0;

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
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: "http://localhost:3000",
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	// Production starts closed. The tests of playing run with it open.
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
const { queueTuning } = await import("./services/queue");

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
		testEnv.RENOWN_FLEET = "off";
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

	test("the backpack and loadout are what the game server reported, and nothing before that", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		authSession = { user: { id: "merc-1", name: "Real merc" } };
		const headers = { authorization: `Bearer ${syncToken}` };
		const owned = async () => {
			const me = (await (await request("/api/renown/me")).json()) as {
				profile: Record<string, unknown>;
			};
			const profile = (await (
				await request("/api/renown/profile")
			).json()) as Record<string, unknown>;
			const pick = (from: Record<string, unknown>) => ({
				equippedSpell: from.equippedSpell,
				spellTokens: from.spellTokens,
				tokens: from.tokens,
			});
			// Both ways to read a profile agree.
			expect(pick(me.profile)).toEqual(pick(profile));
			return pick(profile);
		};

		// No game server has reported on this player: nothing is made up.
		expect(await owned()).toEqual({
			equippedSpell: null,
			spellTokens: [],
			tokens: {},
		});

		const first = await postJson(
			"/api/renown/server-sync",
			makePayload({
				inventory: {
					equippedSpell: "bats",
					spellTokens: { bats: 2, fireball: 1, not_a_spell: 4 },
					tokens: {
						"class:freelance:soldier": 12,
						"weapon:mercenary:primary": 1,
					},
				},
			}),
			headers
		);
		expect(first.status).toBe(202);
		expect(await owned()).toEqual({
			equippedSpell: "bats",
			spellTokens: ["fireball", "bats"],
			tokens: { "class:freelance:soldier": 12, "weapon:mercenary:primary": 1 },
		});

		// A plugin older than the field leaves the last report in place.
		const older = await postJson(
			"/api/renown/server-sync",
			makePayload({ sequence: 2 }),
			headers
		);
		expect(older.status).toBe(202);
		expect((await owned()).tokens).toEqual({
			"class:freelance:soldier": 12,
			"weapon:mercenary:primary": 1,
		});

		// The player used the last Bats token: it is no longer equipped.
		const spent = await postJson(
			"/api/renown/server-sync",
			makePayload({
				inventory: {
					equippedSpell: "bats",
					spellTokens: { fireball: 1 },
					tokens: {},
				},
				sequence: 3,
			}),
			headers
		);
		expect(spent.status).toBe(202);
		expect(await owned()).toEqual({
			equippedSpell: null,
			spellTokens: ["fireball"],
			tokens: {},
		});

		// A token key the game cannot have is refused.
		const forged = await postJson(
			"/api/renown/server-sync",
			makePayload({
				inventory: {
					equippedSpell: null,
					spellTokens: {},
					tokens: { "class:legendary:soldier": 1 },
				},
				sequence: 4,
			}),
			headers
		);
		expect(forged.status).toBe(400);
	});

	test("the store lists nothing while nothing can be delivered", async () => {
		const portal = (await (await request("/api/renown/portal")).json()) as {
			shopItems: unknown[];
			spellShop: unknown[];
		};
		expect(portal.shopItems).toEqual([]);
		// Spells are paid with shards earned in the game, and they do work.
		expect(portal.spellShop.length).toBeGreaterThan(0);
	});

	test("says whether spells can be bought on the website", async () => {
		const flag = async () =>
			(
				(await (await request("/api/renown/portal")).json()) as {
					webSpellPurchases: boolean;
				}
			).webSpellPurchases;
		expect(await flag()).toBe(false);
		testEnv.RENOWN_WEB_SPELL_PURCHASES = "on";
		try {
			expect(await flag()).toBe(true);
		} finally {
			testEnv.RENOWN_WEB_SPELL_PURCHASES = "off";
		}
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

	test("a Workshop map in the rotation reaches game servers with its Workshop id, mission and contract", async () => {
		// The shortest mission of the first Workshop map: Workshop missions
		// have fewer than the eight waves the old rule asked for.
		const [map] = WORKSHOP_MAPS;
		if (!map) {
			throw new Error("The Workshop catalog is empty");
		}
		const missions = WORKSHOP_MISSIONS.filter(
			(entry) => entry.mapId === map.id
		);
		const mission = [...missions].sort((a, b) => a.waves - b.waves)[0];
		if (!mission) {
			throw new Error("The Workshop map has no mission");
		}
		database.seed("renown_game_config", [
			{
				_id: "current",
				enabledMapIds: [map.id],
				enabledMissionIds: [mission.popfile],
				operation: { ...DEFAULT_ADMIN_CONFIG.operation, rotationPool: "stock" },
			},
		]);
		const headers = { authorization: `Bearer ${syncToken}` };

		const answer = (await (
			await request("/api/renown/playlists/missions/server?map=mvm_decoy")
		).json()) as {
			next: { mapId: string; popfile: string; workshopId: string | null };
		};
		expect(answer.next).toMatchObject({
			mapId: map.id,
			popfile: mission.popfile,
			workshopId: map.workshopId,
		});

		const contractId = workshopMissionContractId(mission.popfile);
		const serverConfig = (await (
			await request("/api/renown/server-config?serverId=teufort-01", {
				headers,
			})
		).json()) as { contracts: { id: string }[] };
		expect(
			serverConfig.contracts.filter((contract) => contract.id === contractId)
		).toHaveLength(1);

		const run = {
			...defaultRun,
			completed: true,
			missionId: mission.popfile.replaceAll(/[^a-z0-9_-]/g, "-"),
			waveStars: [2],
		};
		const short = await postJson(
			"/api/renown/server-sync",
			makePayload({
				map: map.id,
				run: { ...run, wave: mission.waves - 1 },
			}),
			headers
		);
		expect(short.status).toBe(400);
		expect(await short.json()).toEqual({
			error: "A completed Mission must report all of its waves",
		});

		const cleared = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [{ completed: true, id: contractId, progress: 1 }],
				map: map.id,
				run: { ...run, wave: mission.waves },
			}),
			headers
		);
		expect(cleared.status).toBe(202);

		// A map that is in no catalog is still refused.
		const unknown = await postJson(
			"/api/renown/server-sync",
			makePayload({ map: "mvm_not_in_any_catalog", sequence: 2 }),
			headers
		);
		expect(unknown.status).toBe(400);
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
			error: "A completed Mission must report all of its waves",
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
		expect(await accepted.json()).toMatchObject({
			accepted: true,
			contracts: 1,
		});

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

describe("Queue and lobby", () => {
	const mercs = [
		{ id: "merc-1", name: "Example Merc 1", steamId: "76561198000000001" },
		{ id: "merc-2", name: "Example Merc 2", steamId: "76561198000000002" },
		// Each of these is used by one test that counts what a player did.
		{ id: "merc-3", name: "Example Merc 3", steamId: "76561198000000003" },
		{ id: "merc-4", name: "Example Merc 4", steamId: "76561198000000004" },
		{ id: "merc-5", name: "Example Merc 5", steamId: "76561198000000005" },
	] as const;

	type QueueAnswer = {
		lobby: {
			playlists: {
				etaSeconds: number | null;
				fleet: string;
				openSlots: number;
				playlistId: string;
				queued: number;
				servers: number;
			}[];
		};
		ticket: {
			etaSeconds: number | null;
			match: {
				connectAddress: string;
				expiresAt: string;
				serverId: string;
			} | null;
			mercs: string[];
			playlistId: string;
			position: number;
			stage: string;
		} | null;
	};

	function signIn(merc: (typeof mercs)[number]): void {
		authSession = { user: { id: merc.id, name: merc.name } };
	}

	function heartbeat(fields: FakeMongoDocument = {}): FakeMongoDocument {
		return {
			connectAddress: "203.0.113.5:27015",
			label: "Example Missions",
			map: "mvm_mannworks",
			maxPlayers: 6,
			missionId: "",
			mode: "rift",
			players: 5,
			playlistId: "missions",
			sequence: 1,
			serverId: "teufort-01",
			status: "live",
			syncedAt: new Date(),
			...fields,
		};
	}

	function seedServers(...servers: FakeMongoDocument[]): void {
		database.seed("renown_server_heartbeats", servers);
	}

	/** One call as the signed-in player: a look, or a POST when given a path. */
	async function queue(
		post?: "/api/renown/queue" | "/api/renown/queue/leave",
		body: unknown = {}
	): Promise<{ data: QueueAnswer; response: Response }> {
		const response = await (post
			? postJson(post, body)
			: request("/api/renown/queue"));
		return { data: (await response.json()) as QueueAnswer, response };
	}

	function playlist(data: QueueAnswer, id: string) {
		return data.lobby.playlists.find((entry) => entry.playlistId === id);
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		authSession = null;
		setSystemTime();
		// Every look is worked out afresh and nothing is rationed, except
		// where a test says otherwise.
		queueTuning.lobbyMs = 0;
		queueTuning.statusMs = 0;
		queueTuning.wakeAfterMs = 0;
		queueTuning.changesPerWindow = 1000;
		queueTuning.playerWakesPerHour = 1000;
		queueTuning.playerWakesPerDay = 1000;
		testEnv.RENOWN_FLEET_DAILY_WAKES = 1000;
		testEnv.RENOWN_FLEET = "off";
		testEnv.ALCHEMY_API_KEY = undefined;
		testEnv.ALCHEMY_API_URL = undefined;
		testEnv.RENOWN_FLEET_SERVERS = undefined;
		globalThis.fetch = realFetch;
		database.seed(
			"account",
			mercs.map((merc) => ({
				accountId: merc.steamId,
				providerId: "steam",
				userId: merc.id,
			}))
		);
	});

	test("the lobby is public and counts servers, open slots and the queue", async () => {
		seedServers(heartbeat({ players: 4 }));
		const response = await request("/api/renown/lobby");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const lobby = (await response.json()) as QueueAnswer["lobby"];
		expect(
			lobby.playlists.find((entry) => entry.playlistId === "missions")
		).toEqual({
			etaSeconds: null,
			fleet: "off",
			openSlots: 2,
			playlistId: "missions",
			queued: 0,
			servers: 1,
		});
		expect(lobby.playlists.length).toBeGreaterThan(1);
	});

	test("the queue needs a signed-in Steam account", async () => {
		seedServers(heartbeat());
		for (const path of ["/api/renown/queue", "/api/renown/queue/leave"]) {
			const guest = await postJson(path, { playlistId: "missions" });
			expect(guest.status).toBe(401);
			expect(guest.headers.get("cache-control")).toContain("no-store");
		}
		expect((await request("/api/renown/queue")).status).toBe(401);

		authSession = { user: { id: "email-only", name: "Example Email Merc" } };
		const noSteam = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(noSteam.status).toBe(409);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
	});

	test("refuses an unknown playlist and a playlist nobody can serve", async () => {
		signIn(mercs[0]);
		const unknown = await postJson("/api/renown/queue", { playlistId: "nope" });
		expect(unknown.status).toBe(400);
		const empty = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(empty.status).toBe(409);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
	});

	test("holds the open slot for the first player and queues the second", async () => {
		seedServers(heartbeat({ players: 5 }));

		signIn(mercs[0]);
		const first = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(first.response.status).toBe(200);
		expect(first.response.headers.get("cache-control")).toContain("no-store");
		expect(first.data.ticket).toMatchObject({
			match: { connectAddress: "203.0.113.5:27015", serverId: "teufort-01" },
			playlistId: "missions",
			position: 0,
			stage: "ready",
		});
		expect(playlist(first.data, "missions")).toMatchObject({
			openSlots: 0,
			queued: 0,
		});

		signIn(mercs[1]);
		const second = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(second.data.ticket).toMatchObject({
			match: null,
			mercs: ["Example Merc 2"],
			position: 1,
			stage: "searching",
		});
		expect(playlist(second.data, "missions")?.queued).toBe(1);

		// The slot stays with the first player on every later look.
		signIn(mercs[0]);
		expect((await queue()).data.ticket?.stage).toBe("ready");
		signIn(mercs[1]);
		expect((await queue()).data.ticket?.stage).toBe("searching");

		// When the first player gives the slot up, the next in line gets it.
		signIn(mercs[0]);
		const left = await queue("/api/renown/queue/leave");
		expect(left.response.status).toBe(200);
		expect(left.data.ticket).toBeNull();
		signIn(mercs[1]);
		expect((await queue()).data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("a player holds one ticket, and moving it starts at the back", async () => {
		seedServers(
			heartbeat({ players: 6 }),
			heartbeat({
				connectAddress: "203.0.113.6:27015",
				label: "Example Expeditions",
				mode: "expedition",
				players: 6,
				playlistId: "expeditions",
				serverId: "expeditions-01",
			})
		);
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });
		const again = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(again.data.ticket?.position).toBe(1);
		const [kept] = database.documents("renown_queue_tickets");

		const moved = await queue("/api/renown/queue", {
			playlistId: "expeditions",
		});
		expect(moved.data.ticket).toMatchObject({
			playlistId: "expeditions",
			position: 1,
		});
		expect(playlist(moved.data, "missions")?.queued).toBe(0);
		const tickets = database.documents("renown_queue_tickets");
		expect(tickets).toHaveLength(1);
		const joinedAt = (ticket: FakeMongoDocument | undefined) =>
			ticket?.joinedAt instanceof Date ? ticket.joinedAt.getTime() : Number.NaN;
		expect(joinedAt(tickets[0])).toBeGreaterThanOrEqual(joinedAt(kept));
	});

	test("the simulated fleet starts a server for a player who queues", async () => {
		testEnv.RENOWN_FLEET = "simulated";
		const before = (await (
			await request("/api/renown/lobby")
		).json()) as QueueAnswer["lobby"];
		expect(
			before.playlists.find((entry) => entry.playlistId === "blitz")?.fleet
		).toBe("idle");

		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket).toMatchObject({
			match: null,
			position: 1,
			stage: "starting",
		});
		expect(joined.data.ticket?.etaSeconds).toBeGreaterThan(0);
		expect(joined.data.ticket?.etaSeconds).toBeLessThanOrEqual(20);
		expect(playlist(joined.data, "blitz")?.fleet).toBe("starting");
	});

	/**
	 * Turns the Alchemy fleet on with one sleeping server per pool, for Blitz
	 * unless `pools` says otherwise. Only the network is replaced: the real
	 * SDK makes the calls.
	 */
	function alchemyFleet(
		options: { down?: boolean; pools?: string; wakeFails?: boolean } = {}
	) {
		const calls: string[] = [];
		const statuses = new Map<string, string>();
		globalThis.fetch = (async (
			input: Request | string | URL,
			init?: RequestInit
		) => {
			const call =
				input instanceof Request
					? new Request(input, init)
					: new Request(String(input), init);
			const { host, pathname } = new URL(call.url);
			calls.push(`${call.method} ${host}${pathname}`);
			if (options.down) {
				throw new TypeError("fetch failed");
			}
			if (call.headers.get("authorization") !== `Bearer ${alchemyKey}`) {
				return Response.json(
					{ error: { code: "unauthorized", message: "No key" } },
					{ status: 401 }
				);
			}
			const [, id = ""] = /^\/api\/servers\/([^/]+)/.exec(pathname) ?? [];
			if (pathname.endsWith("/wake")) {
				statuses.set(id, "waking");
				// Alchemy failed half way, after the wake took effect.
				if (options.wakeFails) {
					return Response.json(
						{ error: { code: "internal", message: "Failed" } },
						{ status: 500 }
					);
				}
			}
			return Response.json({
				autoHibernate: { enabled: true, idleMinutes: 15 },
				id,
				name: `Renown ${id}`,
				slug: id,
				status: statuses.get(id) ?? "hibernated",
			});
		}) as typeof globalThis.fetch;
		// Each test gets its own Alchemy origin, so no answer of an earlier
		// test is reused.
		alchemyOrigins += 1;
		testEnv.RENOWN_FLEET = "alchemy";
		testEnv.ALCHEMY_API_KEY = alchemyKey;
		testEnv.ALCHEMY_API_URL = `https://alchemy-${alchemyOrigins}.example`;
		testEnv.RENOWN_FLEET_SERVERS = options.pools ?? "blitz=blitz-pool-1";
		return {
			calls,
			statuses,
			wakes: () => calls.filter((call) => call.endsWith("/wake")),
		};
	}

	test("a woken server whose last report is from before it slept wakes no second server", async () => {
		const alchemy = alchemyFleet({ pools: "missions=teufort-01,teufort-02" });
		const start = Date.now();
		setSystemTime(new Date(start));
		// teufort-01 reported just before it fell asleep.
		seedServers(heartbeat({ players: 0, syncedAt: new Date(start - 5000) }));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(joined.data.ticket).toMatchObject({
			match: null,
			stage: "starting",
		});
		expect(alchemy.wakes()).toHaveLength(1);

		// The machine is up, the game still loads a map. The old report is
		// fresh enough to seat on, but it is from before the wake.
		alchemy.statuses.set("teufort-01", "active");
		setSystemTime(new Date(start + 50_000));
		const loading = await queue();
		expect(loading.data.ticket).toMatchObject({
			match: null,
			stage: "starting",
		});

		// Later the old report is too old to seat on. The server still counts
		// as coming up, so the other server stays asleep.
		setSystemTime(new Date(start + 90_000));
		const later = await queue();
		expect(later.data.ticket).toMatchObject({ match: null, stage: "starting" });
		expect(alchemy.wakes()).toHaveLength(1);

		// The game reports: the player gets the slot.
		seedServers(heartbeat({ players: 0, syncedAt: new Date(start + 95_000) }));
		setSystemTime(new Date(start + 100_000));
		const seated = await queue();
		expect(seated.data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("a wake that fails but may have started a server counts against the limits", async () => {
		const alchemy = alchemyFleet({
			pools: "blitz=pool-b;missions=pool-m;expeditions=pool-e",
			wakeFails: true,
		});
		queueTuning.playerWakesPerHour = 1;
		signIn(mercs[4]);
		for (const playlistId of ["blitz", "missions", "expeditions"]) {
			const moved = await queue("/api/renown/queue", { playlistId });
			expect(moved.response.status).toBe(200);
		}
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("the Alchemy fleet wakes a sleeping server for a player who queues", async () => {
		const alchemy = alchemyFleet();
		const before = (await (
			await request("/api/renown/lobby")
		).json()) as QueueAnswer["lobby"];
		expect(
			before.playlists.find((entry) => entry.playlistId === "blitz")?.fleet
		).toBe("idle");
		expect(
			before.playlists.find((entry) => entry.playlistId === "missions")?.fleet
		).toBe("off");
		expect(alchemy.wakes()).toEqual([]);

		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket).toMatchObject({
			match: null,
			position: 1,
			stage: "starting",
		});
		expect(joined.data.ticket?.etaSeconds).toBeGreaterThan(0);
		expect(playlist(joined.data, "blitz")?.fleet).toBe("starting");
		expect(alchemy.wakes()).toHaveLength(1);
		expect(alchemy.calls.every((call) => call.includes(".example/"))).toBe(
			true
		);

		// A second player and more looks wake nothing else.
		signIn(mercs[1]);
		const second = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(second.data.ticket).toMatchObject({
			position: 2,
			stage: "starting",
		});
		await queue();
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("the queue keeps working while Alchemy does not answer", async () => {
		const alchemy = alchemyFleet({ down: true });
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket).toMatchObject({ stage: "searching" });

		const lobby = await request("/api/renown/lobby");
		expect(lobby.status).toBe(200);
		expect(
			playlist(
				{ lobby: (await lobby.json()) as QueueAnswer["lobby"], ticket: null },
				"blitz"
			)?.fleet
		).toBe("busy");
		expect(alchemy.wakes()).toEqual([]);
	});

	test("a server that sleeps on Alchemy takes no players, whatever it reported last", async () => {
		const alchemy = alchemyFleet();
		// The last report of the server is two minutes old and shows room.
		seedServers(
			heartbeat({
				label: "Example Blitz",
				players: 0,
				playlistId: "blitz",
				serverId: "blitz-pool-1",
				syncedAt: new Date(Date.now() - 40_000),
			})
		);
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.data.ticket).toMatchObject({
			match: null,
			stage: "starting",
		});
		expect(playlist(joined.data, "blitz")).toMatchObject({
			openSlots: 0,
			servers: 0,
		});
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("an Alchemy address the SDK refuses turns the fleet off, not the queue", async () => {
		const alchemy = alchemyFleet();
		testEnv.ALCHEMY_API_URL = "http://alchemy-plain.example";
		seedServers(heartbeat({ players: 5 }));
		expect((await request("/api/renown/lobby")).status).toBe(200);
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket?.stage).toBe("ready");
		expect(playlist(joined.data, "blitz")?.fleet).toBe("off");
		expect(alchemy.calls).toEqual([]);
	});

	test("a held slot is not counted twice once its player is on the server", async () => {
		seedServers(heartbeat({ players: 4 }));
		signIn(mercs[0]);
		const first = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(first.data.ticket?.stage).toBe("ready");
		expect(playlist(first.data, "missions")?.openSlots).toBe(1);

		// The first player joined: the server reports one more. The slot is
		// still held for two minutes, but it is the same slot.
		seedServers(heartbeat({ players: 5 }));
		expect(playlist((await queue()).data, "missions")?.openSlots).toBe(1);
		signIn(mercs[1]);
		const second = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(second.data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("a player who asks in a flood gets the last answer again", async () => {
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });

		queueTuning.statusMs = 60_000;
		expect((await queue()).data.ticket?.stage).toBe("searching");
		const reads = collectionReads.get("renown_queue_tickets") ?? 0;
		seedServers(heartbeat({ players: 5 }));
		for (let look = 0; look < 5; look += 1) {
			expect((await queue()).data.ticket?.stage).toBe("searching");
		}
		expect(collectionReads.get("renown_queue_tickets") ?? 0).toBe(reads);

		// Leaving and joining always get a fresh answer.
		const left = await queue("/api/renown/queue/leave");
		expect(left.data.ticket).toBeNull();
		const back = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(back.data.ticket?.stage).toBe("ready");
	});

	test("the public lobby is worked out once for many visitors", async () => {
		seedServers(heartbeat({ players: 4 }));
		const openSlots = async () =>
			playlist(
				{
					lobby: (await (
						await request("/api/renown/lobby")
					).json()) as QueueAnswer["lobby"],
					ticket: null,
				},
				"missions"
			)?.openSlots;
		// The first look is worked out afresh, then kept.
		expect(await openSlots()).toBe(2);
		queueTuning.lobbyMs = 60_000;
		seedServers(heartbeat({ players: 6 }));
		expect(await openSlots()).toBe(2);
		queueTuning.lobbyMs = 0;
		expect(await openSlots()).toBe(0);
	});

	test("a server is started only for a player who waited a moment", async () => {
		const alchemy = alchemyFleet();
		queueTuning.wakeAfterMs = 8000;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.data.ticket?.stage).toBe("searching");
		setSystemTime(new Date(start + 4000));
		expect((await queue()).data.ticket?.stage).toBe("searching");
		expect(alchemy.wakes()).toEqual([]);

		// A misclick that is taken back starts nothing.
		await queue("/api/renown/queue/leave");
		setSystemTime(new Date(start + 20_000));
		expect(alchemy.wakes()).toEqual([]);

		await queue("/api/renown/queue", { playlistId: "blitz" });
		setSystemTime(new Date(start + 28_500));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("one player gets two server starts an hour", async () => {
		const alchemy = alchemyFleet({
			pools: "blitz=pool-b;missions=pool-m;expeditions=pool-e",
		});
		queueTuning.playerWakesPerHour = 2;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[2]);
		for (const playlistId of ["blitz", "missions"]) {
			const moved = await queue("/api/renown/queue", { playlistId });
			expect(moved.data.ticket?.stage).toBe("starting");
		}
		expect(alchemy.wakes()).toHaveLength(2);

		// The third playlist has a sleeping server too, but this player has
		// no start left. Another player still gets one.
		const third = await queue("/api/renown/queue", {
			playlistId: "expeditions",
		});
		expect(third.data.ticket?.stage).toBe("searching");
		expect(playlist(third.data, "expeditions")?.fleet).toBe("idle");
		expect(alchemy.wakes()).toHaveLength(2);

		// An hour later the player has starts again.
		setSystemTime(new Date(start + 3_601_000));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		expect(alchemy.wakes()).toHaveLength(3);
	});

	test("no server is started beyond the daily limit for all players", async () => {
		const alchemy = alchemyFleet();
		testEnv.RENOWN_FLEET_DAILY_WAKES = 0;
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.data.ticket?.stage).toBe("searching");
		expect((await queue()).data.ticket?.stage).toBe("searching");
		expect(alchemy.wakes()).toEqual([]);
	});

	test("a player who joins and leaves in a flood is refused for a moment", async () => {
		seedServers(heartbeat({ players: 6 }));
		queueTuning.changesPerWindow = 6;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[3]);
		for (let change = 0; change < 3; change += 1) {
			const joined = await postJson("/api/renown/queue", {
				playlistId: "missions",
			});
			expect(joined.status).toBe(200);
			expect((await postJson("/api/renown/queue/leave", {})).status).toBe(200);
		}
		const refused = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(refused.status).toBe(429);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
		// Looking at the queue is not a change.
		expect((await request("/api/renown/queue")).status).toBe(200);

		setSystemTime(new Date(start + 10_500));
		const later = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(later.status).toBe(200);
	});

	test("refuses a request another site made the player's browser send", async () => {
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });

		// An image tag on another site: no Origin, but the browser says where
		// the request came from.
		const image = await request("/api/renown/queue", {
			headers: { "sec-fetch-site": "cross-site" },
		});
		expect(image.status).toBe(403);
		const script = await postJson(
			"/api/renown/queue/leave",
			{},
			{ origin: "https://other.example" }
		);
		expect(script.status).toBe(403);
		expect(database.documents("renown_queue_tickets")).toHaveLength(1);

		// The portal itself, from its own origin or from the same site.
		const portal = await postJson(
			"/api/renown/queue",
			{ playlistId: "missions" },
			{ origin: testEnv.CORS_ORIGIN, "sec-fetch-site": "cross-site" }
		);
		expect(portal.status).toBe(200);
		const sameSite = await request("/api/renown/queue", {
			headers: { "sec-fetch-site": "same-site" },
		});
		expect(sameSite.status).toBe(200);
		// A page served from the API's own host.
		const sameOrigin = await postJson(
			"/api/renown/queue",
			{ playlistId: "missions" },
			{ host: "api.renown.example", origin: "https://api.renown.example" }
		);
		expect(sameOrigin.status).toBe(200);
		const lookalike = await postJson(
			"/api/renown/queue",
			{ playlistId: "missions" },
			{ host: "api.renown.example", origin: "https://renown.example" }
		);
		expect(lookalike.status).toBe(403);
	});

	test("a held slot is let go soon after the game server says the player arrived", async () => {
		seedServers(heartbeat({ players: 5 }));
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		const seated = await queue("/api/renown/queue", { playlistId: "missions" });
		const heldUntil = Date.parse(seated.data.ticket?.match?.expiresAt ?? "");
		expect(heldUntil).toBe(start + 300_000);

		const config = (serverId: string) =>
			request(
				`/api/renown/player-config?serverId=${serverId}&steamId=${mercs[0].steamId}`,
				{ headers: { authorization: `Bearer ${syncToken}` } }
			);
		// Another server asking about the player changes nothing.
		await config("expeditions-01");
		expect(
			Date.parse((await queue()).data.ticket?.match?.expiresAt ?? "")
		).toBe(heldUntil);

		// The player has no spell loadout, so the answer is a 404. The slot
		// is let go all the same, 45 seconds later.
		expect((await config("teufort-01")).status).toBe(404);
		const arrived = await queue();
		expect(arrived.data.ticket?.stage).toBe("ready");
		expect(Date.parse(arrived.data.ticket?.match?.expiresAt ?? "")).toBe(
			start + 45_000
		);

		// The server counts the player itself by then. The ticket is done and
		// the next player gets the slot that opens.
		setSystemTime(new Date(start + 46_000));
		seedServers(heartbeat({ players: 5, syncedAt: new Date(start + 46_000) }));
		expect((await queue()).data.ticket).toBeNull();
		signIn(mercs[1]);
		const next = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(next.data.ticket?.stage).toBe("ready");
	});

	test("a slot nobody took goes to the next player after five minutes", async () => {
		seedServers(heartbeat({ players: 5 }));
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });
		signIn(mercs[1]);
		const waiting = await queue("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(waiting.data.ticket?.stage).toBe("searching");

		setSystemTime(new Date(start + 299_000));
		seedServers(heartbeat({ players: 5, syncedAt: new Date(start + 299_000) }));
		expect((await queue()).data.ticket?.stage).toBe("searching");

		setSystemTime(new Date(start + 301_000));
		expect((await queue()).data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
		signIn(mercs[0]);
		expect((await queue()).data.ticket).toBeNull();
	});

	test("nobody is seated on a server whose last report is old", async () => {
		seedServers(
			heartbeat({ players: 2, syncedAt: new Date(Date.now() - 100_000) })
		);
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(joined.data.ticket).toMatchObject({
			match: null,
			stage: "searching",
		});
		expect(playlist(joined.data, "missions")).toMatchObject({
			openSlots: 0,
			servers: 1,
		});

		// It reports again: the player is seated.
		seedServers(heartbeat({ players: 2 }));
		expect((await queue()).data.ticket?.stage).toBe("ready");
	});

	test("a started server reports in and takes the players who waited for it", async () => {
		testEnv.RENOWN_FLEET = "simulated";
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", {
			playlistId: "expeditions",
		});
		expect(joined.data.ticket?.stage).toBe("starting");

		// The simulated server is up after 20 seconds and reports in. The
		// look after that seats the player on it.
		setSystemTime(new Date(start + 21_000));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		setSystemTime(new Date(start + 23_000));
		const seated = await queue();
		expect(seated.data.ticket).toMatchObject({
			match: { serverId: "simulated-expeditions" },
			position: 0,
			stage: "ready",
		});
		expect(playlist(seated.data, "expeditions")).toMatchObject({
			openSlots: 5,
			queued: 0,
			servers: 1,
		});
	});

	test("leaving needs a JSON request, so no other site can send it", async () => {
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });
		const form = await request("/api/renown/queue/leave", {
			body: "",
			headers: { "content-type": "text/plain" },
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_queue_tickets")).toHaveLength(1);
	});

	test("the Alchemy fleet stays off without a key", async () => {
		const alchemy = alchemyFleet();
		testEnv.ALCHEMY_API_KEY = undefined;
		signIn(mercs[0]);
		const joined = await postJson("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.status).toBe(409);
		expect(alchemy.calls).toEqual([]);
	});

	test("answers 503 while the database is down", async () => {
		seedServers(heartbeat());
		signIn(mercs[0]);
		downCollections.add("renown_queue_tickets");
		expect((await request("/api/renown/lobby")).status).toBe(503);
		expect((await request("/api/renown/queue")).status).toBe(503);
		expect(
			(await postJson("/api/renown/queue", { playlistId: "missions" })).status
		).toBe(503);
		expect((await postJson("/api/renown/queue/leave", {})).status).toBe(503);
	});
});

describe("Enlisting before play opens", () => {
	const steamId = "76561198000000042";
	const recruit = { user: { id: "recruit-1", name: "Example Recruit" } };
	const emailOnly = { user: { id: "recruit-2", name: "=Example Email" } };
	const admin = {
		user: { id: "admin-1", name: "Example Admin", role: "admin" as const },
	};

	type EnlistAnswer = {
		me: {
			email: string | null;
			enlistedAt: string;
			number: number;
			region: string | null;
			steam: boolean;
		} | null;
		open: boolean;
		recruits: number;
	};

	/** Runs a test the way production starts: with play closed. */
	async function closed(run: () => Promise<void>): Promise<void> {
		testEnv.RENOWN_PLAY = "closed";
		invalidatePortalBootstrap();
		try {
			await run();
		} finally {
			testEnv.RENOWN_PLAY = "open";
			invalidatePortalBootstrap();
		}
	}

	async function enlistment(body?: unknown): Promise<{
		data: EnlistAnswer;
		response: Response;
	}> {
		const response = await (body === undefined
			? request("/api/renown/enlistment")
			: postJson("/api/renown/enlistment", body));
		return { data: (await response.json()) as EnlistAnswer, response };
	}

	async function activityAddresses(): Promise<(string | null)[]> {
		const response = await request("/api/renown/activity");
		const data = activityResponseSchema.parse(await response.json());
		return data.servers.map((server) => server.connectAddress);
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		authSession = null;
		setSystemTime();
		invalidatePortalBootstrap();
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: recruit.user.id },
			{
				accountId: "76561198000000043",
				providerId: "steam",
				userId: admin.user.id,
			},
		]);
		database.seed("renown_server_heartbeats", [
			{
				connectAddress: "203.0.113.5:27015",
				label: "Example Missions",
				map: "mvm_mannworks",
				maxPlayers: 6,
				missionId: "",
				mode: "rift",
				players: 2,
				playlistId: "missions",
				sequence: 1,
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date(),
			},
		]);
	});

	test("an open Renown names its servers and tells the site to let people play", async () => {
		expect(await activityAddresses()).toEqual(["203.0.113.5:27015"]);
		expect((await enlistment()).data).toEqual({
			me: null,
			open: true,
			recruits: 0,
		});
	});

	test("a closed Renown shows its servers without an address to join by", async () => {
		await closed(async () => {
			const activity = await request("/api/renown/activity");
			expect(activity.headers.get("cache-control")).toContain("no-store");
			expect(await activityAddresses()).toEqual([null]);
			const bootstrap = (await (
				await request("/api/renown/bootstrap")
			).json()) as {
				snapshot: { activity: { connectAddress: string | null; id: string }[] };
			};
			expect(bootstrap.snapshot.activity).toHaveLength(1);
			expect(bootstrap.snapshot.activity[0]?.connectAddress).toBeNull();
			expect((await enlistment()).data.open).toBe(false);

			// A signed-in account is no different: it is on the list, not in.
			authSession = recruit;
			expect(await activityAddresses()).toEqual([null]);
			expect((await enlistment()).data.open).toBe(false);
		});
	});

	test("a closed Renown refuses the queue and still shows the lobby", async () => {
		await closed(async () => {
			authSession = recruit;
			for (const path of ["/api/renown/queue", "/api/renown/queue/leave"]) {
				const refused = await postJson(path, { playlistId: "missions" });
				expect(refused.status).toBe(403);
				expect(await refused.json()).toEqual({
					error: "Renown is not open yet",
				});
			}
			expect((await request("/api/renown/queue")).status).toBe(403);
			expect(database.documents("renown_queue_tickets")).toHaveLength(0);
			expect((await request("/api/renown/lobby")).status).toBe(200);
		});
	});

	test("an admin plays a closed Renown, to test the way in", async () => {
		await closed(async () => {
			authSession = admin;
			expect(await activityAddresses()).toEqual(["203.0.113.5:27015"]);
			expect((await enlistment()).data.open).toBe(true);
			const joined = await postJson("/api/renown/queue", {
				playlistId: "missions",
			});
			expect(joined.status).toBe(200);
			// The copy every visitor shares stays without addresses.
			const bootstrap = (await (
				await request("/api/renown/bootstrap")
			).json()) as {
				snapshot: { activity: { connectAddress: string | null }[] };
			};
			expect(bootstrap.snapshot.activity[0]?.connectAddress).toBeNull();
		});
	});

	test("a guest sees the count and cannot enlist", async () => {
		await closed(async () => {
			const look = await enlistment();
			expect(look.response.status).toBe(200);
			expect(look.response.headers.get("cache-control")).toContain("no-store");
			expect(look.data).toEqual({ me: null, open: false, recruits: 0 });
			const guest = await postJson("/api/renown/enlistment", {});
			expect(guest.status).toBe(401);
			expect(database.documents("renown_enlistments")).toHaveLength(0);
		});
	});

	test("each account enlists once and keeps its number", async () => {
		await closed(async () => {
			authSession = recruit;
			expect((await enlistment()).data.me).toBeNull();
			const first = await enlistment({});
			expect(first.response.status).toBe(200);
			expect(first.data.recruits).toBe(1);
			expect(first.data.me).toMatchObject({
				email: null,
				number: 1,
				region: null,
				steam: true,
			});

			authSession = emailOnly;
			const second = await enlistment({
				email: "Merc@Example.com",
				region: "eu",
			});
			expect(second.data.recruits).toBe(2);
			expect(second.data.me).toMatchObject({
				email: "merc@example.com",
				number: 2,
				region: "eu",
				steam: false,
			});

			// Enlisting again changes what was asked for and nothing else.
			authSession = recruit;
			const again = await enlistment({ region: "asia" });
			expect(again.data.recruits).toBe(2);
			expect(again.data.me).toMatchObject({
				enlistedAt: first.data.me?.enlistedAt,
				number: 1,
				region: "asia",
			});
			expect((await enlistment()).data.me).toEqual(again.data.me);

			// A field left out stays; null takes the address off the list.
			authSession = emailOnly;
			expect((await enlistment({})).data.me?.email).toBe("merc@example.com");
			const cleared = await enlistment({ email: null });
			expect(cleared.data.me).toMatchObject({ email: null, region: "eu" });
			expect(database.documents("renown_enlistments")).toHaveLength(2);
		});
	});

	test("refuses a malformed enlistment and one sent from another site", async () => {
		authSession = recruit;
		for (const body of [
			{ region: "moon" },
			{ email: "not-an-address" },
			{ number: 1 },
			[],
		]) {
			expect((await postJson("/api/renown/enlistment", body)).status).toBe(400);
		}
		const foreign = await postJson(
			"/api/renown/enlistment",
			{},
			{ origin: "https://evil.example" }
		);
		expect(foreign.status).toBe(403);
		const form = await request("/api/renown/enlistment", {
			body: "region=eu",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_enlistments")).toHaveLength(0);
	});

	test("answers a look and refuses to enlist while the database is down", async () => {
		authSession = recruit;
		downCollections.add("*");
		const look = await enlistment();
		expect(look.response.status).toBe(200);
		expect(look.data).toEqual({ me: null, open: true, recruits: 0 });
		expect((await postJson("/api/renown/enlistment", {})).status).toBe(503);
	});

	test("only an admin reads who enlisted, and the notice list holds only those who asked", async () => {
		authSession = recruit;
		await enlistment({ region: "eu" });
		authSession = emailOnly;
		await enlistment({ email: "merc@example.com", region: "eu" });

		for (const path of [
			"/api/renown/admin/enlistments",
			"/api/renown/admin/enlistments?format=csv",
		]) {
			expect((await request(path)).status).toBe(403);
			authSession = null;
			expect((await request(path)).status).toBe(403);
			authSession = emailOnly;
		}

		authSession = admin;
		const summary = (await (
			await request("/api/renown/admin/enlistments")
		).json()) as {
			byDay: { count: number; day: string }[];
			byRegion: Record<string, number>;
			latest: { name: string; number: number; steamId: string | null }[];
			total: number;
			withEmail: number;
			withSteam: number;
		};
		expect(summary).toMatchObject({ total: 2, withEmail: 1, withSteam: 1 });
		expect(summary.byRegion).toMatchObject({ eu: 2, unset: 0 });
		expect(summary.byDay.at(-1)).toEqual({
			count: 2,
			day: new Date().toISOString().slice(0, 10),
		});
		expect(summary.latest.map((entry) => entry.number)).toEqual([2, 1]);
		expect(summary.latest[1]?.steamId).toBe(steamId);

		const csv = await request("/api/renown/admin/enlistments?format=csv");
		expect(csv.headers.get("content-type")).toContain("text/csv");
		expect(csv.headers.get("cache-control")).toContain("no-store");
		const lines = (await csv.text()).trim().split("\r\n");
		expect(lines).toHaveLength(2);
		// A name a spreadsheet would run as a formula is defused.
		expect(lines[1]).toStartWith(
			`"2","'=Example Email","merc@example.com","eu","",`
		);
	});
});

describe("Live match board", () => {
	const you = "76561198000000011";
	const squadmate = "76561198000000012";
	const headers = { authorization: `Bearer ${syncToken}` };
	const mission = (() => {
		const first = MVM_MISSIONS[0];
		if (!first) {
			throw new Error("The mission list is empty");
		}
		return first;
	})();
	const contractId = CONTRACTS[0]?.id ?? "";

	function merc(
		uid: number,
		steamId: string,
		overrides: Record<string, unknown> = {}
	) {
		return {
			alive: true,
			bot: false,
			classId: "medic",
			contracts: [
				{ id: contractId, progress: 47, startProgress: 42 },
				{ id: "not-a-real-contract", progress: 3, startProgress: 0 },
			],
			credits: 400,
			damage: 1200,
			healing: 9000,
			name: `Merc ${uid}`,
			seasonLevel: 18,
			steamId,
			support: 300,
			tankDamage: 0,
			uid,
			xpEarned: 850,
			...overrides,
		};
	}

	function report(overrides: Record<string, unknown> = {}) {
		return {
			connectAddress: "203.0.113.10:27015",
			ducksEarned: 0,
			label: "Expeditions 01",
			map: mission.mapId,
			maxPlayers: 6,
			missionId: mission.id,
			mode: "rift",
			phase: "wave",
			players: [
				merc(3, you),
				merc(4, squadmate, {
					classId: "heavy",
					contracts: [{ id: contractId, progress: 9, startProgress: 1 }],
					xpEarned: 120,
				}),
				merc(5, "", {
					bot: true,
					classId: "engineer",
					contracts: undefined,
					name: "Bot Engie",
					seasonLevel: undefined,
					steamId: undefined,
					xpEarned: undefined,
				}),
			],
			playlistId: "missions",
			robotsLeft: 14,
			robotsTotal: 30,
			runId: "run-1",
			serverId: "expeditions-01",
			startedAt: new Date(Date.now() - 60_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 3,
			waveStars: [3, 2],
			waves: 6,
			...overrides,
		};
	}

	async function signedIn(userId: string, steamId: string) {
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId },
		]);
		authSession = { user: { id: userId, name: "Example Merc" } };
	}

	async function readLive() {
		const response = await request("/api/renown/live");
		return {
			body: (await response.json()) as {
				match: Record<string, unknown> | null;
			},
			response,
		};
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		authSession = null;
		setSystemTime();
	});

	test("a closed Renown hands out no link to bring friends into a match", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		await signedIn("merc-1", you);
		expect((await readLive()).body.match?.connectAddress).toBe(
			"203.0.113.10:27015"
		);
		testEnv.RENOWN_PLAY = "closed";
		try {
			const closed = (await readLive()).body.match;
			expect(closed?.serverId).toBe("expeditions-01");
			expect(closed?.connectAddress).toBeNull();
			authSession = {
				user: { id: "merc-1", name: "Example Admin", role: "admin" },
			};
			expect((await readLive()).body.match?.connectAddress).toBe(
				"203.0.113.10:27015"
			);
		} finally {
			testEnv.RENOWN_PLAY = "open";
		}
	});

	test("a game server needs the sync token and a known server ID", async () => {
		expect((await postJson("/api/renown/server-live", report())).status).toBe(
			503
		);
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report({ serverId: "unknown-01" }),
					headers
				)
			).status
		).toBe(403);
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report({ players: [{ uid: 1 }] }),
					headers
				)
			).status
		).toBe(400);
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report({
						syncedAt: new Date(Date.now() - 600_000).toISOString(),
					}),
					headers
				)
			).status
		).toBe(409);
		expect(database.documents("renown_live_matches")).toHaveLength(0);
	});

	test("a player sees the squad and only their own contracts and XP", async () => {
		expect(
			(await postJson("/api/renown/server-live", report(), headers)).status
		).toBe(202);
		await signedIn("merc-live-1", you);
		const { body, response } = await readLive();
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("no-store");
		const match = body.match;
		expect(match).not.toBeNull();
		expect(match?.serverId).toBe("expeditions-01");
		expect(match?.missionTitle).toBe(mission.name);
		expect(match?.difficulty).toBe(mission.difficulty);
		expect(match?.robotsLeft).toBe(14);
		expect(match?.waves).toBe(6);
		expect(match?.xpEarned).toBe(850);
		// Contracts the season does not know are dropped.
		expect(match?.contracts).toEqual([
			{ id: contractId, progress: 47, startProgress: 42 },
		]);
		const players = match?.players as Array<Record<string, unknown>>;
		expect(players.map((player) => player.classId)).toEqual([
			"medic",
			"heavy",
			"engineer",
		]);
		expect(players.filter((player) => player.isYou)).toHaveLength(1);
		expect(players[0]?.isYou).toBe(true);
		// No Steam IDs and no other merc's contracts or XP leave the API.
		const text = JSON.stringify(body);
		expect(text).not.toContain(you);
		expect(text).not.toContain(squadmate);
		expect(text).not.toContain("not-a-real-contract");
		expect(text).not.toContain('"progress":9');
	});

	test("a squadmate reads the same match with their own contracts", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		await signedIn("merc-live-2", squadmate);
		const { body } = await readLive();
		expect(body.match?.xpEarned).toBe(120);
		expect(body.match?.contracts).toEqual([
			{ id: contractId, progress: 9, startProgress: 1 },
		]);
		const players = body.match?.players as Array<Record<string, unknown>>;
		expect(players[1]?.isYou).toBe(true);
	});

	test("no match for a guest, a player not on a server, or a stale report", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		expect((await request("/api/renown/live")).status).toBe(401);

		await signedIn("merc-live-3", "76561198000000013");
		expect((await readLive()).body.match).toBeNull();

		await signedIn("merc-live-1", you);
		setSystemTime(new Date(Date.now() + 121_000));
		expect((await readLive()).body.match).toBeNull();
	});

	test("an older report never replaces a newer one", async () => {
		await postJson("/api/renown/server-live", report({ wave: 4 }), headers);
		const older = await postJson(
			"/api/renown/server-live",
			report({
				syncedAt: new Date(Date.now() - 10_000).toISOString(),
				wave: 2,
			}),
			headers
		);
		expect(older.status).toBe(409);
		await signedIn("merc-live-1", you);
		expect((await readLive()).body.match?.wave).toBe(4);
	});

	test("a win drops the robot count, and the last merc leaving ends the match", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		const won = report({ phase: "won" });
		delete (won as Record<string, unknown>).robotsLeft;
		delete (won as Record<string, unknown>).robotsTotal;
		await postJson("/api/renown/server-live", won, headers);
		await signedIn("merc-live-1", you);
		const after = (await readLive()).body.match;
		expect(after?.phase).toBe("won");
		expect(after?.robotsLeft).toBeNull();

		await postJson("/api/renown/server-live", report({ players: [] }), headers);
		expect((await readLive()).body.match).toBeNull();
		expect(database.documents("renown_live_matches")).toHaveLength(0);
	});

	test("a match without extraction reports none and no haul", async () => {
		await postJson("/api/renown/server-live", report(), headers);
		await signedIn("merc-live-1", you);
		const match = (await readLive()).body.match;
		expect(match?.extraction).toBeNull();
		expect(match?.haul).toBe(0);
	});

	test("an Expedition shows each merc their own haul and the way out", async () => {
		const closesAt = new Date(Date.now() + 40_000).toISOString();
		const expedition = (extraction: Record<string, unknown>) =>
			report({
				extraction,
				mode: "expedition",
				players: [
					merc(3, you, { haul: 1240 }),
					merc(4, squadmate, { haul: 5577 }),
				],
				playlistId: "expeditions",
				waves: undefined,
			});
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					expedition({ closesAt, inWaves: 0, open: true }),
					headers
				)
			).status
		).toBe(202);

		await signedIn("merc-live-1", you);
		const mine = await readLive();
		expect(mine.body.match?.haul).toBe(1240);
		expect(mine.body.match?.extraction).toEqual({
			closesAt,
			inWaves: 0,
			open: true,
		});
		// A squadmate's haul is theirs alone.
		const text = JSON.stringify(mine.body);
		expect(text).not.toContain("5577");

		await signedIn("merc-live-2", squadmate);
		const theirs = await readLive();
		expect(theirs.body.match?.haul).toBe(5577);

		// Closed again: the countdown is gone and the wave count is back.
		setSystemTime(new Date(Date.now() + 5000));
		await postJson(
			"/api/renown/server-live",
			expedition({ inWaves: 3, open: false }),
			headers
		);
		expect((await readLive()).body.match?.extraction).toEqual({
			closesAt: null,
			inWaves: 3,
			open: false,
		});

		// Called in: it opens when the next wave starts.
		setSystemTime(new Date(Date.now() + 5000));
		await postJson(
			"/api/renown/server-live",
			expedition({ inWaves: 0, open: false }),
			headers
		);
		expect((await readLive()).body.match?.extraction).toEqual({
			closesAt: null,
			inWaves: 0,
			open: false,
		});
	});

	test("a malformed extraction or haul is refused", async () => {
		for (const bad of [
			report({ extraction: { inWaves: -1, open: false } }),
			report({ extraction: { inWaves: 2, open: false, reward: 9 } }),
			report({ extraction: { closesAt: "soon", inWaves: 0, open: true } }),
			report({ players: [merc(3, you, { haul: -5 })] }),
			report({ players: [merc(3, you, { haul: 1.5 })] }),
		]) {
			expect(
				(await postJson("/api/renown/server-live", bad, headers)).status
			).toBe(400);
		}
		expect(database.documents("renown_live_matches")).toHaveLength(0);
	});
});

describe("Contract points and bonus objectives", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	const admin: AuthSession = {
		user: { id: "admin-1", name: "Admin", role: "admin" },
	};
	// Example data only: a made-up contract worth 100 CP with one bonus
	// objective that counts three times.
	const contractRow = {
		cadence: "weekly",
		displayName: "Robot Wrangler",
		event: "player_death",
		id: "cp-robot-wrangler",
		map: "mvm_rottenburg",
		mode: "rift",
		points: 2,
		target: 100,
	};
	const objectiveRow = {
		cadence: "weekly",
		displayName: "Giant slayer",
		event: "player_death",
		filters: { giant: "1" },
		id: "cp-robot-wrangler-giant",
		map: "mvm_rottenburg",
		mode: "rift",
		parent: "cp-robot-wrangler",
		points: 10,
		target: 3,
	};

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		authSession = null;
		invalidatePortalBootstrap();
	});

	async function serverContracts() {
		const response = await request(
			"/api/renown/server-config?serverId=teufort-01",
			{ headers }
		);
		expect(response.status).toBe(200);
		return ((await response.json()) as { contracts: Record<string, unknown>[] })
			.contracts;
	}

	test("existing contracts reach the game server with no parent and 1 point", async () => {
		const contracts = await serverContracts();
		expect(contracts.length).toBeGreaterThan(0);
		for (const contract of contracts) {
			expect(contract).toMatchObject({ parent: "", points: 1 });
		}
	});

	test("the game server gets parent and points of a contract and its objective", async () => {
		authSession = admin;
		const saved = await postJson("/api/renown/admin/config", {
			contracts: [contractRow, objectiveRow],
		});
		expect(saved.status).toBe(202);
		authSession = null;

		const contracts = await serverContracts();
		expect(
			contracts.find((contract) => contract.id === contractRow.id)
		).toMatchObject({ parent: "", points: 2, target: 100 });
		expect(
			contracts.find((contract) => contract.id === objectiveRow.id)
		).toMatchObject({ parent: contractRow.id, points: 10, target: 3 });
	});

	test("refuses an admin config with a broken objective", async () => {
		authSession = admin;
		const refused: [unknown[], string][] = [
			[
				[contractRow, { ...objectiveRow, parent: "cp-missing" }],
				"Contract cp-robot-wrangler-giant names an unknown parent cp-missing",
			],
			[
				[
					contractRow,
					objectiveRow,
					{ ...objectiveRow, id: "cp-nested", parent: objectiveRow.id },
				],
				"Contract cp-nested has a parent that is an objective itself",
			],
			[
				[contractRow, { ...objectiveRow, cadence: "daily" }],
				"Contract cp-robot-wrangler-giant must have the cadence and mode of its parent",
			],
			[
				[contractRow, { ...objectiveRow, points: 0 }],
				"Contract cp-robot-wrangler-giant points must be a whole number from 1 to 1000",
			],
			[
				[{ ...contractRow, points: 1001 }],
				"Contract cp-robot-wrangler points must be a whole number from 1 to 1000",
			],
			[[{ ...contractRow, points: "2" }], "Invalid admin configuration"],
		];
		for (const [contracts, error] of refused) {
			const response = await postJson("/api/renown/admin/config", {
				contracts,
			});
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({ error });
		}

		const mastery = {
			...objectiveRow,
			bonusXp: 0,
			className: "Heavy",
			masteryLevel: 1,
			season: "season-0",
			weaponName: "Minigun",
		};
		const paid = await postJson("/api/renown/admin/config", {
			masteryContracts: [
				{ ...mastery, id: contractRow.id, parent: undefined },
				{ ...mastery, bonusXp: 50 },
			],
		});
		expect(paid.status).toBe(400);
		expect(await paid.json()).toEqual({
			error:
				"Contract cp-robot-wrangler-giant is an objective and pays no reward",
		});
		expect(database.documents("renown_game_config")).toHaveLength(0);
	});

	test("sync accepts objective progress up to the objective's own goal", async () => {
		authSession = admin;
		const saved = await postJson("/api/renown/admin/config", {
			contracts: [contractRow, objectiveRow],
		});
		expect(saved.status).toBe(202);
		authSession = null;

		const accepted = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [
					{ completed: false, id: contractRow.id, progress: 26 },
					{ completed: false, id: objectiveRow.id, progress: 2 },
				],
			}),
			headers
		);
		expect(accepted.status).toBe(202);
		expect(await accepted.json()).toMatchObject({
			accepted: true,
			contracts: 2,
		});

		const over = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [{ completed: true, id: objectiveRow.id, progress: 4 }],
				sequence: 2,
			}),
			headers
		);
		expect(over.status).toBe(400);
		expect(await over.json()).toEqual({
			error: "Contract progress exceeds its goal",
		});
	});
});
