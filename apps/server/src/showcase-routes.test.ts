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
	DEFAULT_PROFILE,
	MVM_MISSIONS,
	MVM_ROBOTS,
	SPELLS,
} from "@renown/game-data";
import { ObjectId } from "mongodb";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { syncXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, stats and dates below are made up.

interface AuthSession {
	user: { id: string; name: string };
}

/** What a save answers. */
interface Saved {
	choices: string[];
	refused: string[];
	slots: string[];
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

/** How many of the next Steam link lookups fail, as in a short outage. */
let failingLinkReads = 0;

mock.module("@renown/db", () => ({
	client: {
		collection: (name: string) => {
			const collection = database.collection(name);
			if (name !== "account") {
				return collection;
			}
			return {
				...collection,
				findOne: async (...args: Parameters<typeof collection.findOne>) => {
					if (failingLinkReads > 0) {
						failingLinkReads -= 1;
						throw new Error("Example outage");
					}
					return await collection.findOne(...args);
				},
			};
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

/** Example accounts only. */
const ada = {
	id: "66f1a0c2b3d4e5f601234567",
	name: "Example Curator",
	steamId: "76561198000010001",
};
const ben = { id: "case-merc-2", name: "Example Email Merc" };

const baseXp = syncXp(0);

const spell = SPELLS[0]?.id ?? "";
const decoy = MVM_MISSIONS.find((m) => m.mapId === "mvm_decoy");
const decoyRobot = MVM_ROBOTS.find((robot) =>
	robot.missions.some((s) => s.missionId === decoy?.popfile)
);

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

function as(user: { id: string; name: string } | null) {
	authSession = user ? { user: { id: user.id, name: user.name } } : null;
}

async function put(slots: unknown): Promise<Response> {
	return request("/api/renown/showcase", {
		body: JSON.stringify({ slots }),
		headers: { "content-type": "application/json" },
		method: "PUT",
	});
}

async function sync(fields: Record<string, unknown>) {
	sequence += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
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
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
}

const inventory = (spells: Record<string, number>) => ({
	inventory: { equippedSpell: null, spellTokens: spells, tokens: {} },
});

beforeEach(() => {
	database.clear();
	failingLinkReads = 0;
	as(null);
	sequence = 0;
	clock = START;
	setSystemTime(new Date(clock));
	database.seed("account", [
		{
			accountId: ada.steamId,
			providerId: "steam",
			userId: new ObjectId(ada.id),
		},
	]);
});

afterAll(() => {
	setSystemTime();
});

describe("Profile showcase", () => {
	test("owned items are saved in order, the rest refused", async () => {
		if (!(decoy && decoyRobot && spell)) throw new Error("no example data");
		database.seed("renown_run_sessions", [
			{
				_id: "run-1",
				completed: true,
				missionId: decoy.popfile,
				steamId: ada.steamId,
			},
		]);
		// A robot is collected by meeting it on a wave, not by the clear.
		database.seed("renown_robot_log", [
			{
				_id: `${ada.steamId}:${decoyRobot.id}`,
				destroyed: 1,
				firstSeenAt: new Date(START),
				giant: false,
				robotId: decoyRobot.id,
				seen: 1,
				steamId: ada.steamId,
			},
		]);
		await sync({
			contracts: [
				{ completed: true, id: "class-mastery-pyro-1", progress: 100 },
			],
			stats: { robotsKilled: 100 },
			...inventory({ [spell]: 1 }),
		});
		as(ada);
		const wanted = [
			"coin:scrap-merchant:0",
			"mastery:pyro:1",
			`spell:${spell}`,
			"coin:scrap-merchant:3",
			"stamp:mvm_decoy",
			`robot:${decoyRobot.id}`,
			"mastery:spy:1",
			"grade:1",
			"collector:50",
		];
		const response = await put(wanted);
		expect(response.status).toBe(200);
		const saved = (await response.json()) as Saved;
		expect(saved.slots).toEqual([
			"coin:scrap-merchant:0",
			"mastery:pyro:1",
			`spell:${spell}`,
			"stamp:mvm_decoy",
			`robot:${decoyRobot.id}`,
		]);
		// Only the first six keys are looked at; the rest are not featured.
		expect(saved.refused).toEqual(["coin:scrap-merchant:3"]);
		const second = await put([
			`robot:${decoyRobot.id}`,
			"grade:1",
			"collector:1",
			"coin:scrap-merchant:0",
		]);
		const kept = (await second.json()) as Saved;
		// The seal is saved at the Collector level the merc has by now.
		const seal = kept.choices.find((key) => key.startsWith("collector:")) ?? "";
		expect(seal).not.toBe("collector:1");
		expect(kept.slots).toEqual([
			`robot:${decoyRobot.id}`,
			"grade:1",
			seal,
			"coin:scrap-merchant:0",
		]);
		expect(kept.refused).toEqual([]);
		const own = (await (await request("/api/renown/showcase")).json()) as {
			slots: string[];
		};
		expect(own.slots).toHaveLength(4);
	});

	test("a defeated Halloween boss can be featured, one only met cannot", async () => {
		const at = new Date(START);
		database.seed("renown_robot_log", [
			{
				_id: `${ada.steamId}:halloween-merasmus`,
				class: "halloween",
				destroyed: 1,
				firstSeenAt: at,
				robotId: "halloween-merasmus",
				seen: 1,
				steamId: ada.steamId,
			},
			{
				_id: `${ada.steamId}:halloween-monoculus`,
				class: "halloween",
				destroyed: 0,
				firstSeenAt: at,
				robotId: "halloween-monoculus",
				seen: 2,
				steamId: ada.steamId,
			},
		]);
		await sync({});
		as(ada);
		const response = await put([
			"boss:halloween-merasmus",
			"boss:halloween-monoculus",
			"boss:halloween-pumpkin",
		]);
		expect(response.status).toBe(200);
		const saved = (await response.json()) as Saved;
		expect(saved.slots).toEqual(["boss:halloween-merasmus"]);
		expect(saved.refused).toEqual([
			"boss:halloween-monoculus",
			"boss:halloween-pumpkin",
		]);
	});

	test("the public shelf drops what the merc no longer owns", async () => {
		await sync({ stats: { robotsKilled: 100 }, ...inventory({ [spell]: 1 }) });
		as(ada);
		await put([`spell:${spell}`, "coin:scrap-merchant:0"]);
		as(null);
		const shelf = async () =>
			(
				(await (
					await request(`/api/renown/showcase/player/${ada.steamId}`)
				).json()) as {
					slots: string[];
				}
			).slots;
		expect(await shelf()).toEqual([`spell:${spell}`, "coin:scrap-merchant:0"]);
		// The spell token is spent: it leaves the shelf, the coin stays.
		await sync({ stats: { robotsKilled: 100 }, ...inventory({}) });
		expect(await shelf()).toEqual(["coin:scrap-merchant:0"]);
		const stranger = await request(
			"/api/renown/showcase/player/76561198000010999"
		);
		expect(((await stranger.json()) as { slots: string[] }).slots).toEqual([]);
		expect((await request("/api/renown/showcase/player/nope")).status).toBe(
			400
		);
	});

	test("a coin and a shield move up with the next tier, in one case", async () => {
		const rank = (n: number) => ({
			completed: true,
			id: `class-mastery-pyro-${n}`,
			progress: 100,
		});
		await sync({ contracts: [rank(1)], stats: { robotsKilled: 100 } });
		as(ada);
		await put(["coin:scrap-merchant:0", "grade:1", "mastery:pyro:1"]);
		await sync({
			contracts: [rank(1), rank(2)],
			stats: { robotsKilled: 1000 },
		});
		const risen = ["coin:scrap-merchant:1", "grade:1", "mastery:pyro:2"];
		const own = (await (await request("/api/renown/showcase")).json()) as {
			choices: string[];
			slots: string[];
		};
		expect(own.slots).toEqual(risen);
		// The picker offers what stands on the shelf.
		expect(own.choices).toEqual(expect.arrayContaining(risen));
		const shelf = async () =>
			(
				(await (
					await request(`/api/renown/showcase/player/${ada.steamId}`)
				).json()) as { slots: string[] }
			).slots;
		expect(await shelf()).toEqual(risen);
		// A read writes nothing.
		expect(database.documents("renown_showcases")[0]?.slots).toEqual([
			"coin:scrap-merchant:0",
			"grade:1",
			"mastery:pyro:1",
		]);
		// Two tiers of one coin, saved before and after it was struck again.
		await put(["coin:scrap-merchant:0", "coin:scrap-merchant:1", "grade:1"]);
		expect(await shelf()).toEqual(["coin:scrap-merchant:1", "grade:1"]);
	});

	test("a save from a page older than a new tier keeps the item", async () => {
		const pyro = { completed: true, id: "class-mastery-pyro-1", progress: 100 };
		await sync({ contracts: [pyro], stats: { robotsKilled: 100 } });
		as(ada);
		const old = ["coin:scrap-merchant:0", "mastery:pyro:1", "grade:1"];
		await put(old);
		await sync({
			contracts: [pyro, { ...pyro, id: "class-mastery-pyro-2" }],
			stats: { robotsKilled: 1000 },
		});
		// The page still has the old tiers, and one the merc never reached.
		const response = await put([...old, "coin:scrap-merchant:3"]);
		expect(response.status).toBe(200);
		const saved = (await response.json()) as Saved;
		const risen = ["coin:scrap-merchant:1", "mastery:pyro:2", "grade:1"];
		expect(saved.slots).toEqual(risen);
		expect(saved.refused).toEqual(["coin:scrap-merchant:3"]);
		// The page takes a key that is not a choice off the shelf.
		expect(saved.choices).toEqual(expect.arrayContaining(risen));
		expect(database.documents("renown_showcases")[0]?.slots).toEqual(risen);
	});

	test("a Steam link that cannot be read saves nothing and drops nothing", async () => {
		await sync({ stats: { robotsKilled: 100 } });
		as(ada);
		const slots = ["coin:scrap-merchant:0", "grade:1"];
		await put(slots);
		// Only that one read fails: the rest of the request would go through.
		failingLinkReads = 1;
		expect((await put(slots)).status).toBe(503);
		expect(database.documents("renown_showcases")[0]).toMatchObject({
			slots,
			steamId: ada.steamId,
		});
		failingLinkReads = 1;
		expect((await request("/api/renown/showcase")).status).toBe(503);
		const own = (await (await request("/api/renown/showcase")).json()) as {
			slots: string[];
		};
		expect(own.slots).toEqual(slots);
	});

	test("recruitment and profile badges can be featured, also without Steam", async () => {
		testEnv.RENOWN_PLAY = "closed";
		try {
			as(ada);
			const enlisted = await request("/api/renown/enlistment", {
				body: "{}",
				headers: { "content-type": "application/json" },
				method: "POST",
			});
			expect(enlisted.status).toBe(200);
			const saved = (await (
				await put(["medal:Founding Merc", "medal:Recruiter"])
			).json()) as {
				refused: string[];
				slots: string[];
			};
			expect(saved.slots).toEqual(["medal:Founding Merc"]);
			expect(saved.refused).toEqual(["medal:Recruiter"]);
		} finally {
			testEnv.RENOWN_PLAY = "open";
		}
		as(ben);
		const badge = DEFAULT_PROFILE.badges[0];
		if (badge) {
			const own = (await (
				await put([`medal:${badge}`, "coin:scrap-merchant:0"])
			).json()) as {
				slots: string[];
			};
			expect(own.slots).toEqual([`medal:${badge}`]);
		}
	});

	test("your own answer lists every choice, and each choice saves", async () => {
		// A merc no game server has reported yet: season level 1, as the site
		// shows them, so the first grade is theirs.
		as(ada);
		const fresh = (await (await request("/api/renown/showcase")).json()) as {
			choices: string[];
			slots: string[];
		};
		expect(fresh.slots).toEqual([]);
		expect(fresh.choices).toContain("grade:1");
		expect(fresh.choices.some((key) => key.startsWith("coin:"))).toBe(false);

		await sync({
			contracts: [
				{ completed: true, id: "class-mastery-pyro-1", progress: 100 },
			],
			stats: { robotsKilled: 100 },
			...inventory({ [spell]: 1 }),
		});
		const own = (await (await request("/api/renown/showcase")).json()) as {
			choices: string[];
		};
		expect(own.choices).toContain("coin:scrap-merchant:0");
		expect(own.choices).toContain("mastery:pyro:1");
		expect(own.choices).toContain(`spell:${spell}`);
		expect(own.choices).toContain("grade:1");
		// Whatever is offered is kept, six at a time.
		const picked = own.choices.slice(0, 6);
		const saved = (await (await put(picked)).json()) as Saved;
		expect(saved.refused).toEqual([]);
		expect(saved.slots).toEqual(picked);
		expect(saved.choices).toEqual(own.choices);
	});

	test("the showcase needs a session and a clean body", async () => {
		expect((await request("/api/renown/showcase")).status).toBe(401);
		expect((await put(["coin:scrap-merchant:0"])).status).toBe(401);
		as(ada);
		expect((await put("nope")).status).toBe(400);
		expect(
			(await put(Array.from({ length: 13 }, () => "grade:1"))).status
		).toBe(400);
	});
});
