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
	ALWAYS_TRACKED_CONTRACTS,
	battlePassXpForLevel,
	COLLECTOR_POINTS,
	type CollectorStanding,
	DEFAULT_ADMIN_CONFIG,
	MAX_SERVER_CONTRACTS,
	passForSeason,
	resolveSeason,
	SANTA_HAT,
	SMISSMAS_CONTRACTS,
	SMISSMAS_REWARDS,
} from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { MONTHLY_FROM_AUGUST } from "./test-helpers/seasons";
import { seasonSyncXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, XP and dates below are made up.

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
const ORIGIN = "http://localhost:3000";

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: ORIGIN,
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: ORIGIN,
	STEAM_API_KEY: undefined as string | undefined,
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
// After the mocks, as the app: the store reaches the database modules.
const { gameServerContracts } = await import("./smissmas-store");

const merc = {
	id: "smissmas-merc-1",
	name: "Example Merc",
	steamId: "76561198000045001",
};

// The monthly chain from August 2026 (test-helpers/seasons.ts): December 2026
// is Season 4 (Smissmas), January and February 2027 are not.
const DECEMBER = Date.parse("2026-12-10T12:00:00.000Z");
const JANUARY = Date.parse("2027-01-02T12:00:00.000Z");
const FEBRUARY = Date.parse("2027-02-10T12:00:00.000Z");
const SMISSMAS_IDS = SMISSMAS_CONTRACTS.map((contract) => contract.id);
let clock = DECEMBER;
let sequence = 0;

function setClock(ms: number) {
	clock = ms;
	setSystemTime(new Date(ms));
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

interface ServerConfig {
	contracts: {
		actorField: string;
		amountField: string;
		event: string;
		filters: Record<string, string>;
		id: string;
		rewards: { bonusXp: number; cosmetic: string; title: string };
		target: number;
	}[];
	theme: string;
}

async function serverConfig(): Promise<ServerConfig> {
	const response = await request(
		"/api/renown/server-config?serverId=teufort-01",
		{ headers: { authorization: `Bearer ${syncToken}` } }
	);
	expect(response.status).toBe(200);
	return (await response.json()) as ServerConfig;
}

async function portalSeasonContracts(): Promise<
	{ id: string; season: string }[]
> {
	const response = await request("/api/renown/portal");
	expect(response.status).toBe(200);
	return (
		(await response.json()) as {
			seasonContracts: { id: string; season: string }[];
		}
	).seasonContracts;
}

/** Every Smissmas contract complete, or only the ids given. */
function finished(ids: readonly string[]) {
	return SMISSMAS_CONTRACTS.filter((contract) => ids.includes(contract.id)).map(
		(contract) => ({
			completed: true,
			id: contract.id,
			progress: contract.goal,
		})
	);
}

async function sync(
	contracts: RenownSyncPayload["contracts"],
	seasonXp = 0
): Promise<Response> {
	sequence += 1;
	return await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts,
			map: "mvm_decoy",
			mode: "rift",
			seasonNumber: resolveSeason(MONTHLY_FROM_AUGUST, new Date(clock)).number,
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId: merc.steamId,
			syncedAt: new Date(clock).toISOString(),
			xp: seasonSyncXp(seasonXp),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

async function accepted(
	contracts: RenownSyncPayload["contracts"],
	seasonXp = 0
): Promise<void> {
	const response = await sync(contracts, seasonXp);
	const data = (await response.json()) as { error?: string };
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
}

function owned(): string[] {
	const wallet = database
		.documents("renown_cosmetics")
		.find((doc) => doc._id === merc.steamId) as
		| { owned?: string[] }
		| undefined;
	return wallet?.owned ?? [];
}

function ledger() {
	return database.documents("renown_smissmas_rewards") as unknown as {
		_id: string;
		badge: string;
		contractId: string;
		items: string[];
		seasonId: string;
		stamp: string;
	}[];
}

/** The merc's Collector points from medals and Smissmas stamps. */
async function medalPoints(): Promise<number> {
	const response = await request(
		`/api/renown/collector/player/${merc.steamId}`
	);
	expect(response.status).toBe(200);
	return ((await response.json()) as CollectorStanding).breakdown.medals;
}

async function portalStamps(): Promise<unknown> {
	const response = await request("/api/renown/portal");
	expect(response.status).toBe(200);
	return ((await response.json()) as { smissmasStamps?: unknown })
		.smissmasStamps;
}

async function useConfig(extra: Record<string, unknown> = {}) {
	await database.collection("renown_game_config").insertOne({
		...DEFAULT_ADMIN_CONFIG,
		_id: "current",
		season: MONTHLY_FROM_AUGUST,
		...extra,
	});
}

beforeEach(async () => {
	database.clear();
	authSession = null;
	sequence = 0;
	setClock(DECEMBER);
	database.seed("account", [
		{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
	]);
	await useConfig();
});

afterAll(() => {
	setSystemTime();
});

describe("Smissmas season board", () => {
	test("December's season wears winter and its pass is Smissmas", () => {
		const december = resolveSeason(MONTHLY_FROM_AUGUST, new Date(DECEMBER));
		expect(passForSeason(december).theme).toBe("smissmas");
	});

	test("game servers track the 10 Smissmas contracts in December", async () => {
		const config = await serverConfig();
		expect(config.theme).toBe("winter");
		const holiday = config.contracts.filter((contract) =>
			contract.id.startsWith("smissmas-")
		);
		expect(holiday.map((contract) => contract.id).sort()).toEqual(
			[...SMISSMAS_IDS].sort()
		);
		for (const contract of holiday) {
			// Counted from a real game event, never paying XP.
			expect(contract.event).toMatch(/^[a-z_]+$/);
			expect(contract.rewards.bonusXp).toBe(0);
		}
		const giants = holiday.find(
			(contract) => contract.id === "smissmas-stocking-stuffers"
		);
		expect(giants).toMatchObject({
			event: "renown_robot_destroyed",
			filters: { giant: "1" },
			target: 25,
		});
		expect(
			holiday.find((contract) => contract.id === "smissmas-gift-wrapped")
		).toMatchObject({ amountField: "currency", event: "mvm_pickup_currency" });
		expect(config.contracts.length).toBeLessThanOrEqual(MAX_SERVER_CONTRACTS);
	});

	test("the portal's season board has them in December", async () => {
		const board = await portalSeasonContracts();
		const holiday = board.filter((contract) =>
			contract.id.startsWith("smissmas-")
		);
		expect(holiday).toHaveLength(10);
		expect(new Set(holiday.map((contract) => contract.season))).toEqual(
			new Set(["season-4"])
		);
	});

	test("they are gone in February", async () => {
		setClock(FEBRUARY);
		const config = await serverConfig();
		expect(config.theme).not.toBe("winter");
		expect(
			config.contracts.some((contract) => contract.id.startsWith("smissmas-"))
		).toBe(false);
		const board = await portalSeasonContracts();
		expect(board.some((contract) => contract.id.startsWith("smissmas-"))).toBe(
			false
		);
	});

	test("an Admin row with the same id keeps Admin's version", async () => {
		database.clear("renown_game_config");
		await useConfig({
			contracts: [
				...DEFAULT_ADMIN_CONFIG.contracts,
				{
					actorField: "all",
					actorType: "auto",
					amountField: "",
					cadence: "season",
					displayName: "Admin's list",
					event: "renown_robot_destroyed",
					filters: {},
					id: "smissmas-naughty-list",
					map: "any",
					mission: "any",
					mode: "any",
					target: 50,
				},
			],
		});
		const config = await serverConfig();
		const rows = config.contracts.filter(
			(contract) => contract.id === "smissmas-naughty-list"
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.target).toBe(50);
	});

	test("a full configured list gives way, as for class mastery", () => {
		const configured = Array.from({ length: MAX_SERVER_CONTRACTS }, (_, n) => ({
			cadence: "season" as const,
			event: "player_death",
			id: `filler-${n}`,
			target: 1,
		}));
		const list = gameServerContracts(
			{
				contracts: configured,
				season: MONTHLY_FROM_AUGUST,
				seasonContracts: [],
			},
			new Date(DECEMBER)
		);
		expect(list).toHaveLength(MAX_SERVER_CONTRACTS);
		const ids = new Set(list.map((contract) => contract.id));
		for (const id of SMISSMAS_IDS) {
			expect(ids.has(id)).toBe(true);
		}
		for (const contract of ALWAYS_TRACKED_CONTRACTS) {
			expect(ids.has(contract.id)).toBe(true);
		}
		// Safe to run on its own result.
		expect(
			gameServerContracts(
				{
					contracts: list,
					season: MONTHLY_FROM_AUGUST,
					seasonContracts: [],
				},
				new Date(DECEMBER)
			)
		).toHaveLength(MAX_SERVER_CONTRACTS);
	});
});

describe("Smissmas rewards", () => {
	test("each contract pays its title or cosmetic, medal and stamp once", async () => {
		await accepted(finished(SMISSMAS_IDS));
		const paid = ledger();
		expect(paid).toHaveLength(10);
		for (const entry of paid) {
			const contract = SMISSMAS_CONTRACTS.find(
				(row) => row.id === entry.contractId
			);
			expect(entry.badge).toBe(contract?.badge ?? "missing");
			expect(entry.stamp).toStartWith("smissmas-stamp-");
			expect(entry.seasonId).toBe("season-4");
		}
		const items = SMISSMAS_REWARDS.filter(
			(reward) => reward.kind !== "stamp"
		).map((reward) => reward.id);
		expect(items).toHaveLength(6);
		// 10 stamps and a season grade are Collector level 13, which pays the
		// titles of levels 5 and 10 in the same sync.
		const all = [...items, "title-pack-rat", "title-hoarder"].sort();
		expect([...owned()].sort()).toEqual(all);

		// The same completions again, twice: nothing new.
		for (let again = 0; again < 2; again++) {
			await accepted(finished(SMISSMAS_IDS));
			expect(ledger()).toHaveLength(10);
			expect([...owned()].sort()).toEqual(all);
		}
	});

	test("a contract not yet complete pays nothing", async () => {
		await accepted([
			{ completed: false, id: "smissmas-naughty-list", progress: 1200 },
		]);
		expect(ledger()).toHaveLength(0);
		expect(owned()).toHaveLength(0);
	});

	test("the Collector level counts the stamps, and still does after the holiday", async () => {
		expect(await medalPoints()).toBe(0);
		await accepted(finished(SMISSMAS_IDS));
		const all = SMISSMAS_IDS.length * COLLECTOR_POINTS.medal;
		expect(await medalPoints()).toBe(all);
		// The contracts left the board, and no game server reports them.
		setClock(FEBRUARY);
		await accepted([]);
		expect(await medalPoints()).toBe(all);
	});

	test("the portal hands the signed-in merc the kept stamps", async () => {
		await accepted(finished(["smissmas-naughty-list"]));
		setClock(FEBRUARY);
		await accepted([]);
		expect(await portalStamps()).toBeUndefined();
		authSession = { user: merc };
		expect(await portalStamps()).toEqual(["smissmas-naughty-list"]);
	});

	test("the Santa hat is owned once, by pass level 10 and by the contract", async () => {
		await accepted([], battlePassXpForLevel(SANTA_HAT.passLevel));
		authSession = { user: merc };
		const hat = passForSeason(
			resolveSeason(MONTHLY_FROM_AUGUST, new Date(clock))
		).rewards.find((reward) => reward.cosmeticId === SANTA_HAT.id);
		expect(hat?.level).toBe(SANTA_HAT.passLevel);
		const claim = async () =>
			await request("/api/renown/season-pass/claim", {
				body: JSON.stringify({ rewardId: hat?.id }),
				headers: { "content-type": "application/json", origin: ORIGIN },
				method: "POST",
			});
		expect((await claim()).status).toBe(200);
		expect((await claim()).status).toBe(200);
		expect(owned().filter((id) => id === SANTA_HAT.id)).toHaveLength(1);
		expect(database.documents("renown_season_pass_claims")).toHaveLength(1);

		// The contract that also pays it: recorded, but the hat stays one.
		await accepted(
			finished(["smissmas-stocking-stuffers"]),
			battlePassXpForLevel(SANTA_HAT.passLevel)
		);
		expect(ledger().map((entry) => entry.contractId)).toEqual([
			"smissmas-stocking-stuffers",
		]);
		expect(owned().filter((id) => id === SANTA_HAT.id)).toHaveLength(1);
	});

	test("a game server that still reports them after the season is not refused", async () => {
		setClock(JANUARY);
		await accepted(finished(["smissmas-nice-list"]));
		expect(owned()).toContain("smissmas-title-nice-list");
	});
});
