import { describe, expect, test } from "bun:test";

import {
	DOWN_REPLY,
	forgetSteamLoadouts,
	HOUR,
	join,
	me,
	merc,
	other,
	PRIVATE_REPLY,
	PUBLIC_REPLY,
	player,
	pumpSteamQueue,
	SMALL_REPLY,
	SOLDIER_REPORT,
	START,
	setClock,
	settleSteamReads,
	signIn,
	steam,
	steamQueueLength,
	steamReplies,
	sync,
	useLoadoutRoutes,
} from "./loadout-routes-harness";

// When the API asks Steam for a backpack (steam-loadout-cache.ts and
// steam-loadout-queue.ts): views answer the copy kept in Mongo; joins,
// Refresh, sign-ins and first views read Steam, within a global budget.

useLoadoutRoutes();

const iso = (ms: number) => new Date(ms).toISOString();
type Classes = Record<
	string,
	{ defindex: number; position: string; quality?: number }[]
>;

describe("Stored copy", () => {
	test("views answer the stored copy and never call Steam by themselves", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		signIn(merc);
		// A burst of first views shares one call.
		await Promise.all([me(), me(), player(merc.steamId), me()]);
		expect(steam.calls).toBe(1);
		for (const hours of [1, 6, 23, 47, 24 * 9]) {
			setClock(START + hours * HOUR);
			const own = await me();
			const seen = await player(merc.steamId);
			expect(own.body.fetchedAt).toBe(iso(START));
			expect(own.body.asOf).toBe(iso(START));
			expect(seen.body.fetchedAt).toBe(iso(START));
		}
		await settleSteamReads();
		expect(steam.calls).toBe(1);
	});

	test("a restart keeps the copy: Steam is not asked again", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		signIn(merc);
		const before = await me();
		expect(steam.calls).toBe(1);
		forgetSteamLoadouts();
		steamReplies.set(merc.steamId, DOWN_REPLY);
		setClock(START + HOUR);
		const after = await me();
		expect(after.response.status).toBe(200);
		expect(after.body).toEqual(before.body);
		expect((await player(merc.steamId)).body.classes).toEqual(
			before.body.classes
		);
		expect(steam.calls).toBe(1);
	});
});

describe("Joins", () => {
	test("a join reads the backpack once, in the background, at most once in six hours", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		await join(merc.steamId);
		expect(steam.calls).toBe(1);
		// The syncs of that session and a second join read nothing.
		await sync(merc.steamId);
		await sync(merc.steamId);
		await join(merc.steamId);
		expect(steam.calls).toBe(1);
		// The view answers the join's read.
		signIn(merc);
		expect((await me()).body.fetchedAt).toBe(iso(START));
		expect(steam.calls).toBe(1);

		// A restart does not forget the six hours: they are in Mongo.
		forgetSteamLoadouts();
		setClock(START + 6 * HOUR - 1000);
		steamReplies.set(merc.steamId, SMALL_REPLY);
		await sync(merc.steamId);
		expect(steam.calls).toBe(1);
		setClock(START + 6 * HOUR);
		await sync(merc.steamId);
		expect(steam.calls).toBe(2);
		const fresh = await me();
		expect(fresh.body.fetchedAt).toBe(iso(START + 6 * HOUR));
		expect((fresh.body.classes as Classes).soldier).toEqual([
			{ defindex: 513, position: "primary", quality: 6 },
		]);
	});
});

describe("Refresh", () => {
	test("reads Steam at once, not within a minute of the last call, ten times a day", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		signIn(merc);
		await me();
		expect(steam.calls).toBe(1);
		// Inside the minute: the stored copy.
		setClock(START + 30_000);
		expect((await me(true)).body.fetchedAt).toBe(iso(START));
		expect(steam.calls).toBe(1);

		// After it, the answer is the new read.
		steamReplies.set(merc.steamId, SMALL_REPLY);
		setClock(START + 61_000);
		const fresh = await me(true);
		expect(fresh.body.fetchedAt).toBe(iso(START + 61_000));
		expect(Object.keys(fresh.body.classes as Classes)).toEqual(["soldier"]);
		expect(steam.calls).toBe(2);

		// Ten Refresh calls a day; the eleventh answers the copy.
		for (let press = 2; press <= 12; press++) {
			setClock(START + press * 61_000);
			await me(true);
		}
		expect(steam.calls).toBe(11);
		const limited = await me(true);
		expect(limited.response.status).toBe(200);
		expect(limited.body.fetchedAt).toBe(iso(START + 10 * 61_000));

		// A new day (UTC) has ten again.
		setClock(Date.parse("2027-05-04T00:00:30.000Z"));
		await me(true);
		expect(steam.calls).toBe(12);
	});
});

describe("Sign-in", () => {
	test("a copy older than a day is read again once per sign-in, in the background", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		signIn(merc, "session-1");
		await me();
		expect(steam.calls).toBe(1);
		// Younger than a day: nothing.
		setClock(START + 23 * HOUR);
		await me();
		await settleSteamReads();
		expect(steam.calls).toBe(1);

		// Older: the view answers the copy and a read runs behind it.
		steamReplies.set(merc.steamId, SMALL_REPLY);
		setClock(START + 25 * HOUR);
		const stale = await me();
		expect(stale.body.fetchedAt).toBe(iso(START));
		await settleSteamReads();
		expect(steam.calls).toBe(2);
		const next = await me();
		expect(next.body.fetchedAt).toBe(iso(START + 25 * HOUR));
		await settleSteamReads();
		expect(steam.calls).toBe(2);

		// The same sign-in a day later: no read; a new sign-in: one.
		setClock(START + 50 * HOUR);
		await me();
		await settleSteamReads();
		expect(steam.calls).toBe(2);
		signIn(merc, "session-2");
		await me();
		await me();
		await settleSteamReads();
		expect(steam.calls).toBe(3);
	});
});

describe("Budget and back-off", () => {
	test("at most 60 Steam calls a minute; the rest wait in line", async () => {
		const ids = Array.from(
			{ length: 61 },
			(_, index) => `7656119800007${String(8000 + index)}`
		);
		for (const id of ids) {
			steamReplies.set(id, PUBLIC_REPLY);
			await sync(id);
		}
		expect(steam.calls).toBe(60);
		expect(steamQueueLength()).toBe(1);
		setClock(START + 59_000);
		pumpSteamQueue();
		await settleSteamReads();
		expect(steam.calls).toBe(60);
		setClock(START + 60_000);
		pumpSteamQueue();
		await settleSteamReads();
		expect(steam.calls).toBe(61);
		expect(steamQueueLength()).toBe(0);
		expect((await player(ids[60] as string)).response.status).toBe(200);
		expect(steam.calls).toBe(61);
	});

	test("Steam errors back off 1, 5, then 30 minutes; the copy is served as of its read", async () => {
		const MINUTE = 60_000;
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		steamReplies.set(other.steamId, PUBLIC_REPLY);
		signIn(merc);
		await me();
		steamReplies.set(merc.steamId, DOWN_REPLY);

		const refreshAt = async (minutes: number) => {
			setClock(START + minutes * MINUTE);
			const { body, response } = await me(true);
			expect(response.status).toBe(200);
			expect(body.fetchedAt).toBe(iso(START));
			expect(body.asOf).toBe(iso(START));
			return steam.calls;
		};
		expect(await refreshAt(2)).toBe(2); // fails: 1 minute
		// Nobody's read calls Steam meanwhile, a first view included.
		expect((await player(other.steamId)).response.status).toBe(503);
		expect(steam.calls).toBe(2);
		expect(await refreshAt(3)).toBe(3); // fails: 5 minutes
		expect(await refreshAt(7)).toBe(3);
		expect(await refreshAt(8)).toBe(4); // fails: 30 minutes
		expect(await refreshAt(37)).toBe(4);

		// Steam is back: a good answer ends the back-off.
		steamReplies.set(merc.steamId, SMALL_REPLY);
		setClock(START + 38 * MINUTE);
		expect((await me(true)).body.fetchedAt).toBe(iso(START + 38 * MINUTE));
		expect((await player(other.steamId)).response.status).toBe(200);
		expect(steam.calls).toBe(6);
	});
});

describe("Game reports and Steam, per class", () => {
	test("per class, the newer of the two wins", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		await sync(merc.steamId);
		expect(steam.calls).toBe(1);
		// An hour later the merc spawns as Soldier in other gear.
		setClock(START + HOUR);
		await sync(merc.steamId, { tfLoadout: SOLDIER_REPORT });
		expect(steam.calls).toBe(1);
		signIn(merc);
		const own = await me();
		const classes = own.body.classes as Classes;
		expect(classes.soldier?.map((item) => item.defindex)).toEqual([
			18, 133, 6, 378, 183,
		]);
		expect(classes.heavy?.map((item) => item.defindex)).toEqual([15, 378]);
		expect(own.body).toMatchObject({
			asOf: iso(START + HOUR),
			fetchedAt: iso(START),
			private: false,
			source: "steam",
		});
		// Only the Soldier is from the game; the Heavy is still Steam's.
		const seenInGame = { soldier: iso(START + HOUR) };
		expect(own.body.seenInGame).toEqual(seenInGame);
		// The backpack is public, so others see the same.
		const seen = await player(merc.steamId);
		expect(seen.body.classes).toEqual(classes);
		expect(seen.body.seenInGame).toEqual(seenInGame);

		// A newer Steam read wins the class back.
		setClock(START + 2 * HOUR);
		const refreshed = await me(true);
		expect(
			(refreshed.body.classes as Classes).soldier?.map((item) => item.defindex)
		).toEqual([205, 378]);
		expect(refreshed.body.asOf).toBe(iso(START + 2 * HOUR));
		expect(refreshed.body).not.toHaveProperty("seenInGame");
	});

	test("a backpack that turns private shows the game loadout to the merc only", async () => {
		steamReplies.set(merc.steamId, PUBLIC_REPLY);
		await sync(merc.steamId, { tfLoadout: SOLDIER_REPORT });
		steamReplies.set(merc.steamId, PRIVATE_REPLY);
		setClock(START + 7 * HOUR);
		await sync(merc.steamId);
		expect(steam.calls).toBe(2);
		signIn(merc);
		const own = await me();
		expect(own.body).toMatchObject({ private: false, source: "game" });
		expect(Object.keys(own.body.classes as Classes)).toEqual(["soldier"]);
		const seen = await player(merc.steamId);
		expect(seen.body).toEqual({
			asOf: iso(START + 7 * HOUR),
			classes: {},
			fetchedAt: iso(START + 7 * HOUR),
			lastRun: {},
			private: true,
			source: "steam",
		});
	});
});
