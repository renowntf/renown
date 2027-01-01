import {
	afterAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { getCasualProgression } from "@renown/game-data";
import { ObjectId } from "mongodb";

import {
	database,
	defaultPayload,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { syncXp } from "./test-helpers/sync-payload";

// XP earned on the site (daily duty, community goals, cake) counts in the
// level at once, and only once: a game server takes it into its own count
// later (#133). Example data only: the mercs, servers and XP are made up.

useRenownRoutes();

const STEAM_ID = defaultPayload.steamId;
const OTHER_STEAM_ID = "76561198000000999";
const PATHS = ["/api/renown/portal", "/api/renown/me"] as const;
const START = Date.parse("2026-12-10T12:00:00.000Z");
let clock = START;
let sequence = 0;

function tick(ms = 60_000) {
	clock += ms;
	setSystemTime(new Date(clock));
}

function grant(id: string, xp: number, steamId = STEAM_ID) {
	return {
		_id: id,
		createdAt: new Date(clock),
		label: id,
		paidAt: null,
		paidBy: null,
		source: id.split(":")[0],
		steamId,
		xp,
	};
}

interface Progression {
	careerLevel: number;
	careerXp: number;
	seasonPassLevel: number;
	seasonXp: number;
}

async function progression(path: string): Promise<Progression> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return ((await response.json()) as { progression: Progression }).progression;
}

/** Expects this XP on the portal and on /me. */
async function expectXp(careerXp: number, seasonXp: number) {
	const answers = await Promise.all(PATHS.map((path) => progression(path)));
	for (const answer of answers) {
		expect(answer.careerXp).toBe(careerXp);
		expect(answer.seasonXp).toBe(seasonXp);
	}
}

interface SyncAnswer {
	birthday: { grants: { xp: number }[]; grantsId?: string };
	xpShare: {
		careerXp: number;
		classXp: Record<string, number>;
		seasonXp: number;
	};
}

/** One sync of the merc with what this server has counted itself. */
async function sync(
	career: number,
	season: number,
	serverId = "teufort-01",
	classXp?: Record<string, number>,
	plugin: Record<string, string> = {}
): Promise<SyncAnswer> {
	tick();
	sequence += 1;
	const response = await postJson(
		"/api/renown/server-sync",
		{
			...makePayload({
				sequence,
				serverId,
				xp: syncXp(career, season),
			}),
			...(classXp ? { classXp } : {}),
		},
		{ authorization: `Bearer ${syncToken}`, ...plugin }
	);
	expect(response.status).toBe(202);
	return (await response.json()) as SyncAnswer;
}

describe("XP from the site in the level (#133)", () => {
	beforeEach(() => {
		clock = START;
		sequence = 0;
		resetRouteInvariants();
		setSystemTime(new Date(clock));
		database.seed("account", [
			{ accountId: STEAM_ID, providerId: "steam", userId: "merc-1" },
		]);
		setSession({ user: { id: "merc-1", name: "Example merc" } });
	});

	afterAll(() => {
		setSystemTime();
	});

	test("counts at once for a merc who never played, and only their own", async () => {
		database.seed("renown_xp_grants", [
			grant("daily-duty:1", 1000),
			grant("community-goal:1", 800),
			grant("daily-duty:other", 900, OTHER_STEAM_ID),
		]);
		await expectXp(1800, 1800);
		const { careerLevel, seasonPassLevel } = await progression(PATHS[0]);
		expect(careerLevel).toBe(getCasualProgression(1800).level);
		expect(seasonPassLevel).toBe(getCasualProgression(1800).level);
	});

	test("is not doubled or lost while a game server takes it", async () => {
		await sync(3000, 2000);
		database.seed("renown_xp_grants", [grant("daily-duty:1", 100)]);
		await expectXp(3100, 2100);
		// The server takes the grant with this answer; its report had none of it.
		const answer = await sync(3000, 2000);
		expect(answer.birthday.grants.map(({ xp }) => xp)).toEqual([100]);
		await expectXp(3100, 2100);
		// A report of another server says nothing about it.
		await sync(50, 50, "expeditions-01");
		await expectXp(3150, 2150);
		// From here the first server's own count holds it.
		expect((await sync(3100, 2100)).birthday.grants).toEqual([]);
		await expectXp(3150, 2150);
	});

	test("is not doubled or lost while an answer is lost and sent again (#784)", async () => {
		const send = (career: number, season: number, paid: string) =>
			sync(career, season, "teufort-01", undefined, {
				"X-Renown-Xp-Grants": paid,
			});
		// The day's first sync brings a daily duty: it is paid and done with.
		const duty = await send(2900, 1900, "none");
		await send(3000, 2000, duty.birthday.grantsId ?? "");
		database.seed("renown_xp_grants", [grant("daily-duty:1", 100)]);
		const lost = await send(3000, 2000, "none");
		expect(lost.birthday.grants.map(({ xp }) => xp)).toEqual([100]);
		await expectXp(3100, 2100);
		// The answer never arrived: this report does not hold the XP either.
		const again = await send(3000, 2000, "none");
		expect(again.birthday).toEqual(lost.birthday);
		await expectXp(3100, 2100);
		// Now the server paid it, and its own count holds it.
		const paid = await send(3100, 2100, again.birthday.grantsId ?? "");
		expect(paid.birthday.grants).toEqual([]);
		await expectXp(3100, 2100);
	});

	test("every sync answer says what the other servers hold, never its own", async () => {
		const first = await sync(3000, 2000, "teufort-01", { medic: 500 });
		expect(first.xpShare).toMatchObject({
			careerXp: 0,
			classXp: {},
			seasonXp: 0,
		});
		const second = await sync(200, 100, "expeditions-01", { medic: 40 });
		expect(second.xpShare).toMatchObject({
			careerXp: 3000,
			classXp: { medic: 500 },
			seasonXp: 2000,
		});
		const third = await sync(3000, 2000, "teufort-01", { medic: 500 });
		expect(third.xpShare).toMatchObject({
			careerXp: 200,
			classXp: { medic: 40 },
			seasonXp: 100,
		});
	});

	test("the level boards show the level the profile shows", async () => {
		await sync(3000, 2000);
		database.seed("renown_xp_grants", [grant("community-goal:1", 20_000)]);
		const boards = [
			["career", 23_000],
			["season", 22_000],
		] as const;
		const answers = await Promise.all(
			boards.map(async ([scope, xp]) => {
				const path = `/api/renown/leaderboards?scope=${scope}`;
				const response = await request(path);
				const { entries } = (await response.json()) as {
					entries: { rank: number; value: number }[];
				};
				return { entries, xp };
			})
		);
		for (const { entries, xp } of answers) {
			expect(entries).toHaveLength(1);
			expect(entries[0]).toMatchObject({
				rank: 1,
				value: getCasualProgression(xp).level,
			});
		}
	});

	test("on the same level the merc with more XP ranks higher", async () => {
		const row = (steamId: string, minutesAgo: number) => ({
			displayName: steamId,
			mapId: "global",
			mode: "global",
			scope: "career",
			steamId,
			unit: "level",
			updatedAt: new Date(clock - minutesAgo * 60_000),
			value: getCasualProgression(3000).level,
		});
		// The merc with less XP got their row first.
		database.seed("renown_leaderboard_entries", [
			row(OTHER_STEAM_ID, 60),
			row(STEAM_ID, 5),
		]);
		database.seed("renown_server_progress", [
			{
				serverId: "teufort-01",
				steamId: OTHER_STEAM_ID,
				syncedAt: new Date(clock),
				xp: { career: 3000, season: 0 },
			},
			{
				serverId: "teufort-01",
				steamId: STEAM_ID,
				syncedAt: new Date(clock),
				xp: { career: 3001, season: 0 },
			},
		]);
		expect(getCasualProgression(3001).level).toBe(
			getCasualProgression(3000).level
		);
		const response = await request("/api/renown/leaderboards?scope=career");
		const { entries } = (await response.json()) as {
			entries: { rank: number; steamId: string }[];
		};
		expect(entries.map(({ rank, steamId }) => [rank, steamId])).toEqual([
			[1, STEAM_ID],
			[2, OTHER_STEAM_ID],
		]);
	});

	test("the top 50 is cut by the XP of now, not by the stored level (#1094)", async () => {
		// 50 mercs without XP had their row first; the last two rows belong to
		// a merc with XP on the first level and one the site took a level up.
		const idOf = (index: number) =>
			`${76_561_198_000_000_000n + BigInt(index)}`;
		const mercs = Array.from({ length: 52 }, (_, index) => ({
			career: index === 50 ? 100 : 0,
			steamId: idOf(index),
		}));
		database.seed(
			"renown_leaderboard_entries",
			mercs.map(({ steamId }, index) => ({
				displayName: steamId,
				mapId: "global",
				mode: "global",
				scope: "career",
				steamId,
				unit: "level",
				updatedAt: new Date(clock - (100 - index) * 60_000),
				value: 1,
			}))
		);
		database.seed(
			"renown_server_progress",
			mercs.map(({ career, steamId }) => ({
				serverId: "teufort-01",
				steamId,
				syncedAt: new Date(clock),
				xp: { career, season: 0 },
			}))
		);
		database.seed("renown_xp_grants", [
			grant("community-goal:1", 20_000, idOf(51)),
		]);
		expect(getCasualProgression(100).level).toBe(1);
		const response = await request("/api/renown/leaderboards?scope=career");
		const { entries } = (await response.json()) as {
			entries: { rank: number; steamId: string; value: number }[];
		};
		expect(entries).toHaveLength(50);
		expect(
			entries.slice(0, 3).map(({ rank, steamId }) => [rank, steamId])
		).toEqual([
			[1, idOf(51)],
			[2, idOf(50)],
			[3, idOf(0)],
		]);
		expect(entries[0]?.value).toBe(getCasualProgression(20_000).level);
	});

	test("the recruitment drive counts from the first visit, once", async () => {
		// The Steam sign-in keeps the account's id as an ObjectId, and every
		// other collection as its text.
		const userId = "66f1a0c2b3d4e5f601234569";
		database.seed("account", [
			{
				accountId: STEAM_ID,
				providerId: "steam",
				userId: new ObjectId(userId),
			},
		]);
		setSession({ user: { id: userId, name: "Example merc" } });
		database.seed("renown_enlistments", [
			{
				_id: userId,
				enlistedAt: new Date("2026-11-20T12:00:00.000Z"),
				name: "Example merc",
				number: 1,
				userId,
			},
		]);
		const first = await progression(PATHS[0]);
		expect(first.careerXp).toBeGreaterThan(0);
		await expectXp(first.careerXp, first.careerXp);
		expect(database.documents("renown_recruit_payouts")).toHaveLength(1);
	});

	test("an old season's XP stays in the career only (#136)", async () => {
		// Season 1 runs to 15 January 2027, Season 2 from the 16th.
		clock = Date.parse("2027-01-10T12:00:00.000Z");
		setSystemTime(new Date(clock));
		const old = grant("daily-duty:1", 5000);
		database.seed("renown_xp_grants", [old]);
		await expectXp(5000, 5000);
		// Season 2: the merc never joined a game, so no server took it.
		tick(10 * 86_400_000);
		await expectXp(5000, 0);
		database.seed("renown_xp_grants", [old, grant("daily-duty:2", 800)]);
		await expectXp(5800, 800);
		const { careerLevel, seasonPassLevel } = await progression(PATHS[0]);
		expect(careerLevel).toBe(getCasualProgression(5800).level);
		expect(seasonPassLevel).toBe(getCasualProgression(800).level);
		expect(careerLevel).toBeGreaterThan(seasonPassLevel);
	});

	test("a visitor has none", async () => {
		database.seed("renown_xp_grants", [grant("daily-duty:1", 100)]);
		setSession(null);
		expect((await progression(PATHS[0])).careerXp).toBe(0);
	});
});
