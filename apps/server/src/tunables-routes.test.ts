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
	COSMETIC_CATALOG,
	DEFAULT_SEASON,
	DEFAULT_TUNABLES,
	PLUGIN_TUNABLE_FIELDS,
	rotationWeeklyGoal,
	ROTATION_WEEKLY_BOSSES,
} from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";

// Example data only: the mercs, servers and dates below are made up.

interface AuthSession {
	user: { id: string; name: string; role?: string };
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
		api: { getSession: async () => withPassedStep(authSession) },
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
const { UNREAD_BAR_SETTINGS } = await import("./tunables-unread");

const ADMIN = { id: "tunables-admin-1", name: "Example Admin", role: "admin" };
const merc = {
	id: "tunables-merc-1",
	name: "Example Merc",
	steamId: "76561198000055001",
};
/** A Wednesday in March 2027: no Smissmas goal runs. */
const NOW = Date.parse("2027-03-10T12:00:00.000Z");

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

async function postJson(path: string, body: unknown): Promise<Response> {
	return await request(path, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json", origin: ORIGIN },
		method: "POST",
	});
}

beforeEach(() => {
	database.clear();
	authSession = null;
	setSystemTime(new Date(NOW));
	database.seed("account", [
		{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
	]);
});

afterAll(() => {
	setSystemTime();
});

describe("Tunables API", () => {
	test("the public read has the site's values and no game server rules", async () => {
		const response = await request("/api/renown/tunables");
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			smissmasOn: boolean;
			tunables: Record<string, Record<string, unknown>>;
		};
		expect(body.tunables.dailyDuty?.punchXp).toBe(
			DEFAULT_TUNABLES.dailyDuty.punchXp
		);
		expect(body.tunables.plugin).toBeUndefined();
		expect(body.tunables.botMultiplier?.enabled).toBe(true);
		expect(body.smissmasOn).toBe(false);
	});

	test("guests and non-admins are refused", async () => {
		expect((await request("/api/renown/admin/tunables")).status).toBe(403);
		authSession = { user: { id: merc.id, name: merc.name } };
		expect((await request("/api/renown/admin/tunables")).status).toBe(403);
		expect(
			(
				await postJson("/api/renown/admin/tunables", {
					tunables: { dailyDuty: { punchXp: 5 } },
				})
			).status
		).toBe(403);
		expect((await request("/api/renown/admin/bosses/preview")).status).toBe(
			403
		);
		expect(database.documents("renown_game_config")).toHaveLength(0);
	});

	test("out of range and unknown keys are refused with a plain message", async () => {
		authSession = { user: ADMIN };
		const range = await postJson("/api/renown/admin/tunables", {
			tunables: { dailyDuty: { punchXp: 1_000_000 } },
		});
		expect(range.status).toBe(400);
		expect(await range.json()).toEqual({
			error:
				"Tunable dailyDuty.punchXp must be a whole number from 0 to 100000",
		});
		const unknown = await postJson("/api/renown/admin/tunables", {
			tunables: { dailyDuty: { coffee: 1 } },
		});
		expect(unknown.status).toBe(400);
		expect(await unknown.json()).toEqual({
			error: "Unknown tunable dailyDuty.coffee",
		});
		// The whole-config save refuses it the same way.
		const config = await postJson("/api/renown/admin/config", {
			tunables: { robotTiers: { gradeSplit: [90, 28, 14, 6, 2] } },
		});
		expect(config.status).toBe(400);
		expect(await config.json()).toEqual({
			error: "Tunable robotTiers.gradeSplit must add up to 100",
		});
	});

	test("a bar setting nothing reads is refused by name, never saved", async () => {
		authSession = { user: ADMIN };
		const { cosmetics } = DEFAULT_TUNABLES;
		const priced = COSMETIC_CATALOG.find(
			({ source }) => source.kind === "bars"
		);
		for (const key of UNREAD_BAR_SETTINGS) {
			const value =
				key === "prices" ? { [priced?.id ?? ""]: 7 } : cosmetics[key] + 1;
			const body = {
				tunables: { cosmetics: { careerLevel: 4, [key]: value } },
			};
			for (const page of ["tunables", "config"]) {
				const answer = await postJson(`/api/renown/admin/${page}`, {
					...body,
					...(page === "config" ? { version: null } : {}),
				});
				expect([key, page, answer.status]).toEqual([key, page, 400]);
				expect(await answer.json()).toEqual({
					error: `Not saved. The game does not use these settings yet: cosmetics.${key}`,
				});
			}
		}
		// Nor one that the game servers' plugins have built in.
		const plugin = await postJson("/api/renown/admin/tunables", {
			tunables: { plugin: { afkMinutes: 9 }, smissmas: { hatPassLevel: 7 } },
		});
		expect(await plugin.json()).toEqual({
			error:
				"Not saved. The game does not use these settings yet: plugin.afkMinutes, smissmas.hatPassLevel",
		});
		expect(database.documents("renown_game_config")).toHaveLength(0);
	});

	test("an old bar value that is stored blocks no other save", async () => {
		const sold = COSMETIC_CATALOG.find(({ source }) => source.kind === "bars");
		const cosmetics = { prices: { [sold?.id ?? ""]: 7 }, wave: 5 };
		await database
			.collection("renown_game_config")
			.insertOne({ _id: "current", tunables: { cosmetics } });
		authSession = { user: ADMIN };
		// The Season page sends back everything it read.
		const saveAll = async (tunables: object) => {
			const read = await request("/api/renown/admin/config");
			const config = (await read.json()) as object;
			return await postJson("/api/renown/admin/config", {
				...config,
				tunables,
			});
		};
		const saveOwn = (tunables: object) =>
			postJson("/api/renown/admin/tunables", { tunables });
		for (const [save, punchXp] of [
			[saveAll, 250],
			[saveOwn, 300],
		] as const) {
			const other = { cosmetics, dailyDuty: { punchXp } };
			expect((await save(other)).status).toBe(202);
			const higher = { cosmetics: { ...cosmetics, wave: 6 } };
			expect((await save(higher)).status).toBe(400);
			expect(database.documents("renown_game_config")[0]).toMatchObject({
				tunables: other,
			});
		}
		// Back to the default saves, set or left out.
		const { wave } = DEFAULT_TUNABLES.cosmetics;
		expect((await saveOwn({ cosmetics: { wave } })).status).toBe(202);
	});

	test("the bar settings the game reads save, next to unchanged ones", async () => {
		authSession = { user: ADMIN };
		const { cosmetics } = DEFAULT_TUNABLES;
		const read = Object.keys(cosmetics).filter(
			(key) => !(UNREAD_BAR_SETTINGS as readonly string[]).includes(key)
		);
		// Read by routes/game-server-bars.ts. A new setting belongs in one list.
		expect(read.sort()).toEqual(["careerLevel", "chaosCrystal", "seasonLevel"]);
		const saved = await postJson("/api/renown/admin/tunables", {
			tunables: { cosmetics: { ...cosmetics, careerLevel: 4 } },
		});
		expect(saved.status).toBe(202);
		const { changes } = (await saved.json()) as { changes: unknown[] };
		expect(changes).toHaveLength(1);
		expect(changes[0]).toMatchObject({
			key: "cosmetics.careerLevel",
			new: 4,
			old: cosmetics.careerLevel,
		});
	});

	test("a save keeps the history: who, when, which key, old and new", async () => {
		authSession = { user: ADMIN };
		const saved = await postJson("/api/renown/admin/tunables", {
			tunables: { dailyDuty: { punchXp: 250 } },
		});
		expect(saved.status).toBe(202);
		const again = await postJson("/api/renown/admin/tunables", {
			tunables: { dailyDuty: { punchXp: 300 }, playXp: { robotKill: 2 } },
		});
		expect(again.status).toBe(202);
		const read = await request("/api/renown/admin/tunables");
		expect(read.status).toBe(200);
		const body = (await read.json()) as {
			current: typeof DEFAULT_TUNABLES;
			defaults: typeof DEFAULT_TUNABLES;
			history: {
				at: string;
				by: { id: string; name: string };
				key: string;
				new: unknown;
				old: unknown;
			}[];
			sections: unknown[];
			set: string[];
		};
		expect(body.current.dailyDuty.punchXp).toBe(300);
		expect(body.defaults.dailyDuty.punchXp).toBe(100);
		expect(body.set).toEqual(["playXp.robotKill", "dailyDuty.punchXp"]);
		expect(
			body.history.map((entry) => [entry.key, entry.old, entry.new])
		).toEqual([
			["dailyDuty.punchXp", 250, 300],
			["playXp.robotKill", DEFAULT_TUNABLES.playXp.robotKill, 2],
			["dailyDuty.punchXp", 100, 250],
		]);
		expect(body.history[0]?.by).toEqual({ id: ADMIN.id, name: ADMIN.name });
		expect(body.history[0]?.at).toBe(new Date(NOW).toISOString());
		// The game server runs the Bot Multiplier, so the admin form has it.
		expect(
			(body.sections as { id: string }[]).map((section) => section.id)
		).toContain("botMultiplier");
		// The rest of the config stays as it was.
		const config = await request("/api/renown/admin/config");
		expect(
			((await config.json()) as { season: { id: string } }).season.id
		).toBe(DEFAULT_SEASON.id);
	});

	test("a stored document with the retired seasons.passLevels reads and saves", async () => {
		await database.collection("renown_game_config").insertOne({
			_id: "current",
			tunables: { seasons: { passEarlyXp: 800, passLevels: 50 } },
		});
		authSession = { user: ADMIN };
		const read = await request("/api/renown/admin/tunables");
		expect(read.status).toBe(200);
		const body = (await read.json()) as {
			current: { seasons: Record<string, unknown> };
			overrides: { seasons?: Record<string, unknown> };
			set: string[];
		};
		expect(body.overrides.seasons).toEqual({ passEarlyXp: 800 });
		expect(body.set).toEqual(["seasons.passEarlyXp"]);
		expect(body.current.seasons).not.toHaveProperty("passLevels");
		// An Admin tab opened before the deploy sends the old key back.
		const saved = await postJson("/api/renown/admin/tunables", {
			tunables: { seasons: { passEarlyXp: 900, passLevels: 50 } },
		});
		expect(saved.status).toBe(202);
		const stored = database
			.documents("renown_game_config")
			.find((doc) => doc._id === "current") as {
			tunables: { seasons: Record<string, unknown> };
		};
		expect(stored.tunables.seasons).toEqual({ passEarlyXp: 900 });
		// The whole-config save takes it back the same way.
		const config = (await (
			await request("/api/renown/admin/config")
		).json()) as Record<string, unknown> & {
			tunables: { seasons: Record<string, unknown> };
		};
		expect(config.tunables.seasons).toEqual({ passEarlyXp: 900 });
		const whole = await postJson("/api/renown/admin/config", {
			...config,
			tunables: { seasons: { passEarlyXp: 950, passLevels: 50 } },
		});
		expect(await whole.json()).toMatchObject({ saved: true });
		expect(whole.status).toBe(202);
		expect(
			(
				database
					.documents("renown_game_config")
					.find((doc) => doc._id === "current") as {
					tunables: { seasons: Record<string, unknown> };
				}
			).tunables.seasons
		).toEqual({ passEarlyXp: 950 });
	});

	test("a payout uses an override: the daily duty punch pays Admin's XP", async () => {
		authSession = { user: ADMIN };
		expect(
			(
				await postJson("/api/renown/admin/tunables", {
					tunables: { dailyDuty: { punchBars: 3, punchXp: 250 } },
				})
			).status
		).toBe(202);
		authSession = { user: { id: merc.id, name: merc.name } };
		const punch = await request("/api/renown/daily-duty", {
			headers: { origin: ORIGIN },
			method: "POST",
		});
		expect(punch.status).toBe(200);
		const grant = database
			.documents("renown_xp_grants")
			.find(
				(entry) =>
					entry.steamId === merc.steamId && entry.source === "daily-duty"
			);
		expect(grant?.xp).toBe(250);
		const bars = database
			.documents("renown_reward_grants")
			.find((entry) => entry.steamId === merc.steamId && entry.kind === "bars");
		expect(bars?.bars).toBe(3);
	});

	test("game servers get the plugin values in their config answer", async () => {
		authSession = { user: ADMIN };
		await postJson("/api/renown/admin/tunables", {
			tunables: {
				party: { expeditionsMaxPlayers: 9 },
				playXp: { robotKill: 2 },
			},
		});
		const response = await request(
			"/api/renown/server-config?serverId=teufort-01",
			{
				headers: { authorization: `Bearer ${syncToken}` },
			}
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			tunables: Record<string, unknown>;
		};
		expect(Object.keys(body.tunables).sort()).toEqual([
			...PLUGIN_TUNABLE_FIELDS,
		]);
		const set = { expeditionsMaxPlayers: 9, playXpRobotKill: 2 };
		expect(body.tunables).toMatchObject(set);
		expect(body.tunables.set).toEqual(Object.keys(set));
	});
});

describe("Boss overrides API", () => {
	const weekBoss = rotationWeeklyGoal(NOW).boss.robotId;
	const other =
		ROTATION_WEEKLY_BOSSES.find((boss) => boss.robotId !== weekBoss)?.robotId ??
		"";

	test("a bad edit is refused by the community goal rules", async () => {
		authSession = { user: ADMIN };
		const response = await postJson("/api/renown/admin/tunables", {
			bossOverrides: {
				bosses: {
					[weekBoss]: { patch: { phaseEdits: { "1": { armor: 0 } } } },
				},
			},
		});
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: `Boss ${weekBoss}: phase 1: armor must be above 0, at most 1`,
		});
		const unknown = await postJson("/api/renown/admin/tunables", {
			bossOverrides: { bosses: { "no-such-boss": { enabled: false } } },
		});
		expect(await unknown.json()).toEqual({
			error: "Unknown boss no-such-boss",
		});
	});

	test("a disabled boss leaves the rotation and a pinned boss runs its week", async () => {
		authSession = { user: ADMIN };
		const saved = await postJson("/api/renown/admin/tunables", {
			bossOverrides: { bosses: { [weekBoss]: { enabled: false } } },
		});
		expect(saved.status).toBe(202);
		const goals = await request("/api/renown/community-goals");
		const weekly = (
			(await goals.json()) as {
				goals: { definition: { boss: { robotId: string }; cadence: string } }[];
			}
		).goals.find((goal) => goal.definition.cadence === "weekly");
		expect(weekly?.definition.boss.robotId).not.toBe(weekBoss);

		const tuesday = "2027-03-09";
		await postJson("/api/renown/admin/tunables", {
			bossOverrides: {
				pins: [{ at: tuesday, bossId: other, cadence: "weekly" }],
			},
		});
		const preview = await request(
			"/api/renown/admin/bosses/preview?cadence=weekly"
		);
		expect(preview.status).toBe(200);
		const body = (await preview.json()) as {
			goal: { boss: { robotId: string } };
			preview: {
				curves: { pace: number; status: string }[];
				plannedClears: number;
			};
		};
		expect(body.goal.boss.robotId).toBe(other);
		expect(body.preview.curves.map((curve) => curve.status)).toEqual([
			"escaped",
			expect.any(String),
			"defeated",
		]);
		const history = (await (
			await request("/api/renown/admin/tunables")
		).json()) as {
			history: { key: string }[];
		};
		// The second save replaced the layer: the pin in, the switch out.
		expect(history.history.map((entry) => entry.key)).toEqual([
			"bosses.pins",
			`bosses.${weekBoss}`,
			`bosses.${weekBoss}`,
		]);
	});
});
