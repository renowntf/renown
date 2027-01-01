import { describe, expect, setSystemTime, test } from "bun:test";
import { type FriendsAnswer, getCasualProgression } from "@renown/game-data";

import {
	AVATAR,
	database,
	forgetSteamFriends,
	leader,
	MEMBER_GONE_MS,
	post,
	request,
	STRANGER_TO_RENOWN,
	second,
	setSteamFriends,
	signIn,
	status,
	steamCalls,
	steamKey,
	testEnv,
	third,
	usePartyRoutes,
} from "./party-routes-harness";

usePartyRoutes();

describe("Steam friends", () => {
	async function friends(): Promise<FriendsAnswer> {
		const response = await request("/api/renown/friends");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("no-store");
		const text = await response.text();
		// The Web API key never leaves the server.
		expect(text).not.toContain(steamKey);
		return JSON.parse(text) as FriendsAnswer;
	}

	test("lists friends, who is on Renown and who is in the party", async () => {
		signIn(leader);
		await post("/invite", { steamId: third.steamId });
		signIn(second);
		// The second merc joins by code, so the leader's list shows them in.
		signIn(leader);
		const code = (await status()).party?.code;
		signIn(second);
		await post("/join", { code });

		signIn(leader);
		const answer = await friends();
		expect(answer.problem).toBeNull();
		expect(answer.more).toBe(0);
		expect(answer.friends).toEqual([
			{
				displayName: "Steam Name 02",
				image: AVATAR,
				inParty: true,
				invited: false,
				// No game server reported them yet: no level, no runs together.
				lastPlayedAt: null,
				level: null,
				onRenown: true,
				// The party they are in, and how its leader lets friends in.
				party: { members: 2, mode: "freely", requested: false },
				playedTogether: 0,
				status: "in_tf2",
				steamId: second.steamId,
				takesInvites: true,
			},
			{
				displayName: "Steam Name 03",
				// A picture from anywhere but Steam is not passed on.
				image: null,
				inParty: false,
				invited: true,
				lastPlayedAt: null,
				level: null,
				onRenown: true,
				party: null,
				playedTogether: 0,
				status: "online",
				steamId: third.steamId,
				takesInvites: true,
			},
			{
				displayName: "Steam Name 91",
				image: null,
				inParty: false,
				invited: false,
				lastPlayedAt: null,
				level: null,
				onRenown: false,
				party: null,
				playedTogether: 0,
				status: "offline",
				steamId: STRANGER_TO_RENOWN,
				takesInvites: true,
			},
		]);
	});

	test("a friend who closed the site is in no party, and not counted in one", async () => {
		signIn(second);
		const code = (await post("/create")).data.party?.code;
		signIn(third);
		await post("/join", { code });
		const partiesOf = async () => {
			signIn(leader);
			const { friends: listed } = await friends();
			return [second, third].map(
				({ steamId }) =>
					listed.find((friend) => friend.steamId === steamId)?.party
			);
		};
		const both = { members: 2, mode: "freely" as const, requested: false };
		expect(await partiesOf()).toEqual([both, both]);

		// Only the third merc's site still asks.
		setSystemTime(new Date(Date.now() + MEMBER_GONE_MS - 1000));
		signIn(third);
		await status();
		setSystemTime(new Date(Date.now() + 2000));
		expect(await partiesOf()).toEqual([null, { ...both, members: 1 }]);

		// Then nobody's does, and the list says what a join would.
		setSystemTime(new Date(Date.now() + MEMBER_GONE_MS));
		expect(await partiesOf()).toEqual([null, null]);
		const { error, response } = await post("/join", {
			friend: third.steamId,
		});
		expect(response.status).toBe(404);
		expect(error).toBe("Your friend is not in a party");
	});

	test("level and runs together come from Renown's own records", async () => {
		const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));
		const row = (
			runId: string,
			serverId: string,
			steamId: string,
			day = 1
		) => ({
			runId,
			serverId,
			steamId,
			syncedAt: at(day),
		});
		database.seed("renown_run_sessions", [
			row("run-1", "server-a", leader.steamId, 1),
			row("run-1", "server-a", second.steamId, 1),
			row("run-2", "server-a", leader.steamId, 5),
			row("run-2", "server-a", second.steamId, 5),
			row("run-2", "server-a", STRANGER_TO_RENOWN, 5),
			// The same run number on another game server is another run.
			row("run-2", "server-b", third.steamId, 6),
			// A run the leader was not in.
			row("run-3", "server-a", second.steamId, 7),
		]);
		database.seed("renown_server_progress", [
			// The level counts the XP of every game server.
			{
				serverId: "server-a",
				steamId: second.steamId,
				syncedAt: at(2),
				xp: { career: 90_000 },
			},
			{
				serverId: "server-b",
				steamId: second.steamId,
				syncedAt: at(6),
				xp: { career: 4000 },
			},
			{
				serverId: "server-a",
				steamId: STRANGER_TO_RENOWN,
				syncedAt: at(5),
				xp: { career: 0 },
			},
		]);
		signIn(leader);
		const byId = new Map(
			(await friends()).friends.map((friend) => [friend.steamId, friend])
		);
		expect(byId.get(second.steamId)).toMatchObject({
			lastPlayedAt: at(5).toISOString(),
			level: getCasualProgression(94_000).level,
			playedTogether: 2,
		});
		expect(byId.get(STRANGER_TO_RENOWN)).toMatchObject({
			lastPlayedAt: at(5).toISOString(),
			level: getCasualProgression(0).level,
			playedTogether: 1,
		});
		expect(byId.get(third.steamId)).toMatchObject({
			lastPlayedAt: null,
			level: null,
			playedTogether: 0,
		});
	});

	test("runs where every merc has a run of their own count as together", async () => {
		const noon = Date.UTC(2026, 11, 8, 12);
		const row = (
			steamId: string,
			from: number,
			to: number,
			{ map = "pl_upward", serverId = "server-a" } = {}
		) => ({
			runId: `${map}-s${noon / 1000 + from * 60}`,
			serverId,
			steamId,
			syncedAt: new Date(noon + to * 60_000),
		});
		database.seed("renown_run_sessions", [
			row(leader.steamId, 0, 15),
			row(leader.steamId, 20, 40),
			// In the first run, gone and back in the second: two runs together.
			row(second.steamId, 2, 15),
			row(second.steamId, 20, 25),
			row(second.steamId, 30, 40),
			// After the first and before the second run.
			row(third.steamId, 16, 19),
			// The same time on another game server and on another map.
			row(STRANGER_TO_RENOWN, 0, 15, { serverId: "server-b" }),
			row(STRANGER_TO_RENOWN, 0, 15, { map: "pl_badwater" }),
		]);
		signIn(leader);
		const byId = new Map(
			(await friends()).friends.map((friend) => [friend.steamId, friend])
		);
		expect(byId.get(second.steamId)).toMatchObject({
			lastPlayedAt: new Date(noon + 40 * 60_000).toISOString(),
			playedTogether: 2,
		});
		for (const steamId of [third.steamId, STRANGER_TO_RENOWN]) {
			expect(byId.get(steamId)).toMatchObject({
				lastPlayedAt: null,
				playedTogether: 0,
			});
		}
	});

	test("asks Steam once and remembers the answer for a while", async () => {
		signIn(leader);
		await friends();
		await friends();
		expect(
			steamCalls.filter((path) => path.includes("GetFriendList"))
		).toHaveLength(1);
		expect(
			steamCalls.filter((path) => path.includes("GetPlayerSummaries"))
		).toHaveLength(1);
	});

	/** Steam that answers only once `open` is called. */
	function slowSteam() {
		const answer = globalThis.fetch;
		const gate = Promise.withResolvers<void>();
		const asked = Promise.withResolvers<void>();
		globalThis.fetch = (async (input: string | URL | Request) => {
			asked.resolve();
			await gate.promise;
			return await answer(input);
		}) as typeof fetch;
		return { asked: asked.promise, open: () => gate.resolve() };
	}

	test("a slow Steam holds up nobody else's party", async () => {
		signIn(second);
		await post("/create");
		signIn(leader);
		await post("/create");
		for (const [path, body] of [
			["/invite", { steamId: third.steamId }],
			["/join", { friend: second.steamId }],
		] as const) {
			forgetSteamFriends();
			const steam = slowSteam();
			signIn(leader);
			const waiting = post(path, body);
			await steam.asked;

			signIn(third);
			const other = await Promise.race([
				status(),
				new Promise((resolve) => setTimeout(resolve, 1000, "held up")),
			]);
			steam.open();
			expect(other).toMatchObject({ party: null });
			expect((await waiting).response.status).toBe(200);
		}
		signIn(leader);
		expect(
			(await status()).party?.members.map((member) => member.steamId)
		).toEqual([second.steamId, leader.steamId]);
	});

	test("says why the list is empty", async () => {
		signIn(leader);
		setSteamFriends("private");
		expect(await friends()).toEqual({
			friends: [],
			more: 0,
			problem: "private",
		});
		forgetSteamFriends();
		setSteamFriends("down");
		expect((await friends()).problem).toBe("unavailable");
		forgetSteamFriends();
		testEnv.STEAM_API_KEY = undefined;
		expect((await friends()).problem).toBe("off");
		expect(
			steamCalls.filter((path) => path.includes("GetFriendList"))
		).toHaveLength(2);
	});
});
