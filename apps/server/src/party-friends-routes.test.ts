import { describe, expect, test } from "bun:test";
import { type FriendsAnswer } from "@renown/game-data";

import {
	AVATAR,
	forgetSteamFriends,
	leader,
	post,
	request,
	second,
	setSteamFriends,
	signIn,
	status,
	steamCalls,
	steamKey,
	STRANGER_TO_RENOWN,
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
				onRenown: true,
				// The party they are in, and how its leader lets friends in.
				party: { members: 2, mode: "freely", requested: false },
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
				onRenown: true,
				party: null,
				status: "online",
				steamId: third.steamId,
				takesInvites: true,
			},
			{
				displayName: "Steam Name 91",
				image: null,
				inParty: false,
				invited: false,
				onRenown: false,
				party: null,
				status: "offline",
				steamId: STRANGER_TO_RENOWN,
				takesInvites: true,
			},
		]);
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
