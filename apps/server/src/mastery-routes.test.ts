import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import type { ClassMasterySnapshot, MasteryStrike } from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { syncXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, stats and dates below are made up.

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

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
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

const START = Date.parse("2026-11-20T12:00:00.000Z");
let clock = START;
let sequence = 0;

const ada = {
	id: "mastery-merc-1",
	name: "Example Pyro",
	steamId: "76561198000006001",
};

const baseXp = syncXp(0);

/** One contract row of a sync, as the plugin sends it. */
function row(id: string, progress: number, goal: number) {
	return { completed: progress === goal, id, progress };
}

function syncBody(
	fields: Partial<RenownSyncPayload> = {}
): Record<string, unknown> {
	sequence += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		contracts: [],
		map: "mvm_decoy",
		mode: "rift",
		sequence,
		serverId: "teufort-01",
		stats: {},
		steamId: ada.steamId,
		syncedAt: new Date(clock).toISOString(),
		xp: baseXp,
		...fields,
	};
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

interface SyncAnswer {
	accepted?: boolean;
	error?: string;
	mastery?: MasteryStrike[];
	masteryHeld?: string[];
	masteryWorn?: string | null;
}

async function syncAnswer(
	fields: Partial<RenownSyncPayload> = {}
): Promise<SyncAnswer> {
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify(syncBody(fields)),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as SyncAnswer;
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data;
}

async function sync(fields: Partial<RenownSyncPayload> = {}) {
	return (await syncAnswer(fields)).mastery ?? [];
}

const PYRO_ALL = [
	row("class-mastery-pyro-1", 750, 750),
	row("class-mastery-pyro-2", 1750, 1750),
	row("class-mastery-pyro-3", 550, 550),
	row("class-mastery-pyro-4", 30, 30),
	row("class-mastery-pyro-5", 15, 15),
];

interface Standing {
	classMastery: ClassMasterySnapshot;
	masters: number;
	struckAt: Record<string, string>;
	titles: string[];
}

async function standing(steamId: string): Promise<Standing> {
	const response = await request(`/api/renown/class-mastery/player/${steamId}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Standing;
}

beforeEach(() => {
	database.clear();
	authSession = null;
	sequence = 0;
	clock = START;
	setSystemTime(new Date(clock));
	database.seed("account", [
		{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
	]);
});

afterAll(() => {
	setSystemTime();
});

describe("Class mastery", () => {
	test("game servers are sent every mastery contract, filtered by class or tier", async () => {
		const response = await request(
			"/api/renown/server-config?serverId=teufort-01",
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(response.status).toBe(200);
		const config = (await response.json()) as {
			contracts: {
				actorField: string;
				actorType: string;
				amountField: string;
				event: string;
				filters: Record<string, string>;
				id: string;
				mode: string;
				target: number;
			}[];
		};
		const mastery = config.contracts.filter((c) =>
			c.id.startsWith("class-mastery-")
		);
		// 45 for the nine classes, 15 for the three charged robot tiers.
		expect(mastery).toHaveLength(60);
		expect(config.contracts.length).toBeLessThanOrEqual(512);
		const pyroFire = mastery.find((c) => c.id === "class-mastery-pyro-2");
		expect(pyroFire).toMatchObject({
			actorField: "attacker",
			actorType: "userid",
			amountField: "",
			event: "player_death",
			mode: "any",
			target: 1750,
		});
		expect(pyroFire?.filters.player_class).toBe("pyro");
		expect(pyroFire?.filters.weapon).toContain("degreaser");
		const medicHeal = mastery.find((c) => c.id === "class-mastery-medic-1");
		expect(medicHeal).toMatchObject({
			actorField: "healer",
			amountField: "amount",
		});
		expect(
			mastery.find((c) => c.id === "class-mastery-chaos-1")
		).toMatchObject({
			event: "renown_robot_destroyed",
			filters: { charge: "chaos" },
			target: 2,
		});
	});

	test("a charged robot tier's Rank V gives its title and no nameplate", async () => {
		const cursed = [2, 7, 13, 25, 50].map((goal, index) =>
			row(`class-mastery-chaos-${index + 1}`, goal, goal)
		);
		const news: MasteryStrike[] = [];
		let worn: string | null | undefined;
		for (let call = 0; call < 5; call += 1) {
			const answer = await syncAnswer({ contracts: cursed });
			news.push(...(answer.mastery ?? []));
			worn = answer.masteryWorn;
		}
		expect(news.map((n) => n.rank)).toEqual([1, 2, 3, 4, 5]);
		expect(news[4]).toMatchObject({ classId: "chaos", title: "Cursed Master" });
		expect(worn).toBe("title-chaos-master");
		const wallet = database
			.documents("renown_cosmetics")
			.find((doc) => doc._id === ada.steamId) as
			| { equipped?: Record<string, string | null>; owned?: string[] }
			| undefined;
		expect(wallet?.owned).toContain("title-chaos-master");
		expect(wallet?.owned).not.toContain("nameplate-chaos-master");
		const merc = await standing(ada.steamId);
		expect(merc.classMastery.chaos?.rank).toBe(5);
		// A tier is no class: it does not count towards Grand Mercenary.
		expect(merc.masters).toBe(0);
	});

	test("a done rank is struck once and its XP and title go to one server", async () => {
		expect(
			await sync({ contracts: [row("class-mastery-pyro-1", 40, 750)] })
		).toEqual([]);
		const first = await sync({
			contracts: [row("class-mastery-pyro-1", 750, 750)],
		});
		expect(first).toEqual([
			{
				classId: "pyro",
				name: "Pyro mastery I",
				rank: 1,
				title: "Pyro Recruit",
				xp: 250,
			},
		]);
		// The next sync, from this or another server, does not pay it again.
		expect(
			await sync({ contracts: [row("class-mastery-pyro-1", 750, 750)] })
		).toEqual([]);
		expect(
			await sync({
				contracts: [row("class-mastery-pyro-1", 750, 750)],
				serverId: "expeditions-01",
			})
		).toEqual([]);
		const rows = database.documents("renown_class_mastery");
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			announcedBy: "teufort-01",
			rank: 1,
			xp: 250,
		});
	});

	test("ranks go in order: Rank II done first waits for Rank I", async () => {
		// Ranks II and III done before Rank I (an older plugin counted them all
		// at once): nothing is struck.
		expect(
			await sync({
				contracts: [
					row("class-mastery-pyro-2", 1750, 1750),
					row("class-mastery-pyro-3", 550, 550),
				],
			})
		).toEqual([]);
		expect((await standing(ada.steamId)).titles).toEqual([]);
		// Rank I done: only Rank I fires on this sync.
		const first = await syncAnswer({ contracts: PYRO_ALL.slice(0, 3) });
		expect(first.mastery?.map((n) => n.title)).toEqual(["Pyro Recruit"]);
		expect(first.masteryHeld).toEqual(["pyro:1"]);
		// Then Rank II on its own, then Rank III.
		expect(
			(await sync({ contracts: PYRO_ALL.slice(0, 3) })).map((n) => n.rank)
		).toEqual([2]);
		expect(
			(await sync({ contracts: PYRO_ALL.slice(0, 3) })).map((n) => n.rank)
		).toEqual([3]);
		expect(await sync({ contracts: PYRO_ALL.slice(0, 3) })).toEqual([]);
	});

	test("Rank V is the final reward: the Pyro Master title and nameplate, put on", async () => {
		const ranks: number[] = [];
		let last: SyncAnswer = {};
		for (let call = 0; call < 6; call += 1) {
			last = await syncAnswer({ contracts: PYRO_ALL });
			ranks.push(...(last.mastery ?? []).map((n) => n.rank));
			if (call < 4) {
				expect(last.masteryWorn).toBeNull();
			}
			if (call === 4) {
				expect(last.mastery?.[0]?.title).toBe("Pyro Master");
				expect(last.masteryWorn).toBe("title-pyro-master");
			}
		}
		// One rank per sync, in order, each paid once.
		expect(ranks).toEqual([1, 2, 3, 4, 5]);
		expect(last.masteryHeld).toHaveLength(5);
		const wallet = database
			.documents("renown_cosmetics")
			.find((doc) => doc._id === ada.steamId) as
			| { equipped?: Record<string, string | null>; owned?: string[] }
			| undefined;
		expect(wallet?.owned).toContain("title-pyro-master");
		expect(wallet?.equipped?.title).toBe("title-pyro-master");
		// The Master nameplate comes with it, and goes on too.
		expect(wallet?.owned).toContain("nameplate-pyro-master");
		expect(wallet?.equipped?.nameplate).toBe("nameplate-pyro-master");
		const merc = await standing(ada.steamId);
		expect(merc.classMastery.pyro?.rank).toBe(5);
		expect(merc.masters).toBe(1);
		expect(merc.titles).toEqual(["Pyro Master"]);
		const xp = database
			.documents("renown_class_mastery")
			.reduce((sum, doc) => sum + Number(doc.xp), 0);
		expect(xp).toBe(4500);
	});

	test("a title the merc wears is not swapped for the Master title", async () => {
		database.seed("renown_cosmetics", [
			{
				_id: ada.steamId,
				bars: 0,
				createdAt: new Date(START),
				creditCount: 0,
				credited: [],
				equipped: { title: "title-own-pick" },
				owned: ["title-own-pick"],
				updatedAt: new Date(START),
			},
		]);
		let worn: string | null | undefined;
		for (let call = 0; call < 5; call += 1) {
			worn = (await syncAnswer({ contracts: PYRO_ALL })).masteryWorn;
		}
		expect(worn).toBeNull();
		const wallet = database
			.documents("renown_cosmetics")
			.find((doc) => doc._id === ada.steamId) as
			| { equipped?: Record<string, string | null>; owned?: string[] }
			| undefined;
		expect(wallet?.owned).toContain("title-pyro-master");
		expect(wallet?.equipped?.title).toBe("title-own-pick");
		// The nameplate slot was empty, so the Master nameplate went on.
		expect(wallet?.equipped?.nameplate).toBe("nameplate-pyro-master");
	});

	test("a rank struck early is kept, and the ranks below still go in order", async () => {
		database.seed("renown_class_mastery", [
			{
				_id: `${ada.steamId}:medic:3`,
				announcedAt: new Date(START),
				announcedBy: "teufort-01",
				classId: "medic",
				rank: 3,
				steamId: ada.steamId,
				struckAt: new Date(START),
				xp: 750,
			},
		]);
		const medic = [
			row("class-mastery-medic-1", 50_000, 50_000),
			row("class-mastery-medic-2", 20, 20),
			row("class-mastery-medic-4", 300_000, 300_000),
		];
		const order: string[] = [];
		for (let call = 0; call < 4; call += 1) {
			order.push(...(await sync({ contracts: medic })).map((n) => n.name));
		}
		// Rank III is not paid twice; Rank IV comes after Rank II.
		expect(order).toEqual([
			"Medic mastery I",
			"Medic mastery II",
			"Medic mastery IV",
		]);
	});

	test("the best progress across servers counts, and a struck rank is kept", async () => {
		await sync({ contracts: [row("class-mastery-heavy-1", 60, 750)] });
		await sync({
			contracts: [row("class-mastery-heavy-1", 30, 750)],
			serverId: "expeditions-01",
		});
		const heavy = (await standing(ada.steamId)).classMastery.heavy;
		expect(heavy?.rank).toBe(0);
		expect(heavy?.progress).toBe(60);
		await sync({ contracts: [row("class-mastery-heavy-1", 750, 750)] });
		// Both servers' rows lose the contract later: the rank stays.
		for (const serverId of ["teufort-01", "expeditions-01"]) {
			await sync({ contracts: [], serverId });
		}
		expect((await standing(ada.steamId)).classMastery.heavy?.rank).toBe(1);
	});

	test("the signed-in portal answer carries the ranks", async () => {
		await sync({ contracts: [row("class-mastery-spy-1", 750, 750)] });
		authSession = { user: { id: ada.id, name: ada.name } };
		const response = await request("/api/renown/portal");
		expect(response.status).toBe(200);
		const portal = (await response.json()) as {
			classMastery?: ClassMasterySnapshot;
		};
		expect(portal.classMastery?.spy?.rank).toBe(1);
		expect(portal.classMastery?.spy?.progress).toBe(0);
		const own = await request("/api/renown/class-mastery");
		expect(own.status).toBe(200);
		expect(((await own.json()) as Standing).titles).toEqual(["Spy Recruit"]);
		authSession = null;
		const anonymous = (await (await request("/api/renown/portal")).json()) as {
			classMastery?: unknown;
		};
		expect(anonymous.classMastery).toBeUndefined();
	});

	test("a rank done at the target from before it went up counts, and stays", async () => {
		// 100 robots were Rank I; the game server still says it is done.
		const before = [
			{ completed: true, id: "class-mastery-pyro-1", progress: 100 },
			row("class-mastery-pyro-2", 120, 1750),
		];
		expect((await sync({ contracts: before })).map((n) => n.name)).toEqual([
			"Pyro mastery I",
		]);
		expect(await sync({ contracts: before })).toEqual([]);
		const pyro = (await standing(ada.steamId)).classMastery.pyro;
		expect(pyro?.rank).toBe(1);
		// Progress of the open rank counts on towards the new target.
		expect(pyro?.progress).toBe(120);
	});

	test("progress past a mastery goal is refused like any contract", async () => {
		const response = await request("/api/renown/server-sync", {
			body: JSON.stringify(
				syncBody({
					contracts: [
						{ completed: true, id: "class-mastery-pyro-1", progress: 751 },
					],
				})
			),
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(response.status).toBe(400);
	});
});
