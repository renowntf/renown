import { describe, expect, test } from "bun:test";
import type { PartyMember, PartyStatus, SteamFriend } from "@renown/game-data";

import { parseFriendsAnswer, parsePartyStatus } from "@/components/party-parse";
import {
	blockingLimits,
	friendJoinAction,
} from "@/components/party-settings-view";

// Example mercs and pings only.

function member(
	steamId: string,
	fields: Partial<PartyMember> = {}
): PartyMember {
	return {
		arrivedAt: null,
		away: false,
		cleared: [],
		displayName: `Example ${steamId}`,
		image: null,
		leader: false,
		steamId,
		you: false,
		...fields,
	};
}

const STATUS = parsePartyStatus({
	invites: [],
	me: { steamId: "1" },
	open: true,
	party: {
		code: "K7MV3QXR",
		id: "party-1",
		inviteMode: "request",
		members: [
			{
				displayName: "Example Scout",
				leader: true,
				pingLimit: 80,
				steamId: "1",
				you: true,
			},
			{
				displayName: "Example Heavy",
				pingLimit: 999,
				pings: { "eu-central": 300, mars: 1 },
				steamId: "2",
			},
		],
		pending: [],
		requests: [{ displayName: "Example Engie", sentAt: "", steamId: "3" }],
		selection: { entryIds: [], pick: "chosen" },
	},
	queue: {
		entryIds: [],
		joinedAt: "",
		match: null,
		pingBlock: "No region is inside everyone's ping limit: you 80",
		position: 1,
		stage: "searching",
	},
}) as PartyStatus;

describe("reading matchmaking settings from the party answer", () => {
	test("limits, pings, the invite mode, requests and the block", () => {
		const [scout, heavy] = STATUS.party?.members ?? [];
		expect(scout?.pingLimit).toBe(80);
		// Out of bounds and unknown regions are dropped.
		expect(heavy?.pingLimit).toBeNull();
		expect(heavy?.pings).toEqual({ "eu-central": 300 });
		expect(STATUS.party?.inviteMode).toBe("request");
		expect(STATUS.party?.requests?.map((entry) => entry.steamId)).toEqual([
			"3",
		]);
		expect(STATUS.queue?.pingBlock).toBe(
			"No region is inside everyone's ping limit: you 80"
		);
	});

	test("a friend's party and whether they take invites", () => {
		const answer = parseFriendsAnswer({
			friends: [
				{ party: { members: 2, mode: "invite_only" }, steamId: "5" },
				{
					party: { members: 0, mode: "freely" },
					steamId: "6",
					takesInvites: false,
				},
			],
		});
		expect(answer?.friends[0]).toMatchObject({
			party: { members: 2, mode: "invite_only", requested: false },
			takesInvites: true,
		});
		expect(answer?.friends[1]).toMatchObject({
			party: null,
			takesInvites: false,
		});
	});
});

describe("joining a friend's party", () => {
	const friend = (party: SteamFriend["party"], steamId = "9"): SteamFriend => ({
		displayName: "Example Pyro",
		image: null,
		inParty: false,
		invited: false,
		onRenown: true,
		party,
		status: "online",
		steamId,
	});

	test("follows their leader's invite mode", () => {
		expect(
			friendJoinAction(
				friend({ members: 2, mode: "freely", requested: false }),
				STATUS
			)
		).toBe("join");
		expect(
			friendJoinAction(
				friend({ members: 2, mode: "request", requested: false }),
				STATUS
			)
		).toBe("ask");
		expect(
			friendJoinAction(
				friend({ members: 2, mode: "request", requested: true }),
				STATUS
			)
		).toBe("asked");
		expect(
			friendJoinAction(
				friend({ members: 2, mode: "invite_only", requested: false }),
				STATUS
			)
		).toBe("invite-only");
		expect(friendJoinAction(friend(null), STATUS)).toBeNull();
		// Already in this party.
		expect(
			friendJoinAction(
				friend({ members: 2, mode: "freely", requested: false }, "2"),
				STATUS
			)
		).toBeNull();
	});
});

describe("whose limit blocks a match", () => {
	test("only the members to ask, and only while nothing passes", () => {
		const you = member("1", {
			pingLimit: 80,
			pings: {
				"ap-southeast": 250,
				"eu-central": 30,
				"us-east": 110,
				"us-west": 190,
			},
			you: true,
		});
		const heavy = member("2", {
			pingLimit: 350,
			pings: {
				"ap-southeast": 100,
				"eu-central": 380,
				"us-east": 260,
				"us-west": 200,
			},
		});
		const medic = member("3", { pings: { "eu-central": 60 } });
		expect([...blockingLimits([you, heavy, medic])]).toEqual([
			["1", "Limit 80"],
			["2", "Limit 350"],
		]);
		expect(
			blockingLimits([you, { ...heavy, pingLimit: null, pings: null }]).size
		).toBe(0);
		expect(blockingLimits([you]).size).toBe(0);
	});
});
