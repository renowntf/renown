import {
	afterAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import type { FriendsAnswer, MatchmakingSettings } from "@renown/game-data";

import {
	database,
	heartbeat,
	mercs,
	partyUp,
	post,
	request,
	send,
	signIn,
	status,
	steam,
	resetPartyTest,
	restorePartyTest,
} from "./party-test-harness";

// Matchmaking settings: each merc's own ping limit, the invite mode of the
// party they lead, and ignoring invites. Example data only.

const [leader, second, third] = mercs as [
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
];
const PATH = "/api/renown/matchmaking-settings";
const DEFAULTS: MatchmakingSettings = {
	autoQueue: false,
	ignoreInvites: false,
	inviteMode: "freely",
	pingLimit: null,
};

function put(settings: Partial<MatchmakingSettings>) {
	return send(PATH, "PUT", { ...DEFAULTS, ...settings });
}

/** Saves a merc's settings, a second after the last save. */
async function settle(
	merc: (typeof mercs)[number],
	settings: Partial<MatchmakingSettings>
) {
	setSystemTime(new Date(Date.now() + 1000));
	signIn(merc);
	expect((await put(settings)).status).toBe(200);
}

async function friends(): Promise<FriendsAnswer> {
	const response = await request("/api/renown/friends");
	expect(response.status).toBe(200);
	return (await response.json()) as FriendsAnswer;
}

beforeEach(resetPartyTest);
afterAll(restorePartyTest);

describe("Matchmaking settings", () => {
	test("each merc keeps their own, signed in with Steam", async () => {
		expect((await request(PATH)).status).toBe(401);
		signIn(leader);
		expect(await (await request(PATH)).json()).toEqual(DEFAULTS);
		const saved = await put({ inviteMode: "request", pingLimit: 176 });
		expect(saved.status).toBe(200);
		expect(await saved.json()).toEqual({
			autoQueue: false,
			ignoreInvites: false,
			inviteMode: "request",
			pingLimit: 176,
		});
		expect(await (await request(PATH)).json()).toMatchObject({
			pingLimit: 176,
		});
		// Another merc has their own.
		signIn(second);
		expect(await (await request(PATH)).json()).toEqual(DEFAULTS);
	});

	test("a change is checked and comes twice a second at most", async () => {
		signIn(leader);
		for (const bad of [
			{ pingLimit: 24 },
			{ pingLimit: 351 },
			{ pingLimit: 176.5 },
			{ inviteMode: "anyone" },
			{ ignoreInvites: "yes" },
			{ region: "eu-central" },
		]) {
			expect((await put(bad as never)).status).toBe(400);
		}
		expect((await put({ pingLimit: 25 })).status).toBe(200);
		expect((await put({ pingLimit: 80 })).status).toBe(200);
		expect((await put({ pingLimit: 350 })).status).toBe(429);
		setSystemTime(new Date(Date.now() + 1000));
		expect((await put({ pingLimit: 350 })).status).toBe(200);
		// Only from Renown itself.
		const foreign = await request(PATH, {
			body: JSON.stringify(DEFAULTS),
			headers: {
				"content-type": "application/json",
				origin: "https://elsewhere.example",
			},
			method: "PUT",
		});
		expect(foreign.status).toBe(403);
	});

	test("a save changes only the settings it sends", async () => {
		// An older page sends every field.
		await settle(leader, { inviteMode: "request", pingLimit: 176 });
		const change = async (changes: Partial<MatchmakingSettings>) => {
			setSystemTime(new Date(Date.now() + 1000));
			const response = await send(PATH, "PUT", changes);
			expect(response.status).toBe(200);
			return (await response.json()) as MatchmakingSettings;
		};
		// Two open pages, each with its own change.
		await change({ pingLimit: 90 });
		const all: MatchmakingSettings = {
			autoQueue: false,
			ignoreInvites: true,
			inviteMode: "request",
			pingLimit: 90,
		};
		expect(await change({ ignoreInvites: true })).toEqual(all);
		expect(await (await request(PATH)).json()).toEqual(all);
		// Off is a change too, not a field left out.
		expect(await change({ pingLimit: null })).toEqual({
			...all,
			pingLimit: null,
		});
		// The first save of a merc: the rest stays at the defaults.
		signIn(second);
		expect(await change({ autoQueue: true })).toEqual({
			...DEFAULTS,
			autoQueue: true,
		});
	});

	test("two saves at once keep each other's change", async () => {
		signIn(leader);
		const answers = await Promise.all([
			send(PATH, "PUT", { pingLimit: 90 }),
			send(PATH, "PUT", { inviteMode: "invite_only" }),
		]);
		expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
		expect(await (await request(PATH)).json()).toEqual({
			...DEFAULTS,
			inviteMode: "invite_only",
			pingLimit: 90,
		});
	});

	test("a new limit counts for a ticket already waiting", async () => {
		// The only server is in Asia, too far for the default 150.
		database.seed("renown_server_heartbeats", [
			heartbeat({ location: "sin", serverId: "teufort-01" }),
		]);
		signIn(leader);
		await post("/create");
		const queued = await post("/queue", {
			pings: { "ap-southeast": 200, "eu-central": 40 },
		});
		expect(queued.data.queue?.stage).toBe("searching");
		await settle(leader, { pingLimit: 90 });
		const ticket = database.documents("renown_queue_tickets")[0] as {
			pingLimit: number | null;
		};
		expect(ticket.pingLimit).toBe(90);
		// Another setting leaves the ticket's limit alone.
		setSystemTime(new Date(Date.now() + 1000));
		await send(PATH, "PUT", { ignoreInvites: true });
		expect(database.documents("renown_queue_tickets")[0]).toMatchObject({
			pingLimit: 90,
		});
	});

	test("the party sees each member's limit, and who blocks a match", async () => {
		database.seed("renown_server_heartbeats", [
			heartbeat({ location: "fsn1", players: 2, serverId: "teufort-01" }),
		]);
		await settle(leader, { pingLimit: 80 });
		await settle(second, { pingLimit: 350 });
		await partyUp(leader, second);
		signIn(second);
		await post("/ping", {
			pings: {
				"ap-southeast": 100,
				"eu-central": 380,
				"us-east": 260,
				"us-west": 200,
			},
		});
		signIn(leader);
		const queued = await post("/queue", {
			pings: {
				"ap-southeast": 250,
				"eu-central": 30,
				"us-east": 110,
				"us-west": 190,
			},
		});
		expect(queued.response.status).toBe(200);
		expect(
			queued.data.party?.members.map((member) => member.pingLimit)
		).toEqual([80, 350]);
		// Europe would do for the leader, but the second merc pings it at 380.
		expect(queued.data.queue?.stage).toBe("searching");
		expect(queued.data.queue?.match).toBeNull();
		expect(queued.data.queue?.pingBlock).toBe(
			"No region is inside everyone's ping limit: you 80, Example Merc 2 350"
		);
		// Nobody outside the party sees the limits.
		signIn(third);
		expect((await status()).party).toBeNull();
	});
});

describe("Party invite mode", () => {
	test("friends can freely join from the friends list by default", async () => {
		signIn(leader);
		await post("/create");
		signIn(second);
		const listed = (await friends()).friends.find(
			(friend) => friend.steamId === leader.steamId
		);
		expect(listed?.party).toEqual({
			members: 1,
			mode: "freely",
			requested: false,
		});
		const joined = await post("/join", { friend: leader.steamId });
		expect(joined.response.status).toBe(200);
		expect(joined.data.party?.members).toHaveLength(2);
	});

	test("a request waits for the leader, who accepts or declines", async () => {
		await settle(leader, { inviteMode: "request" });
		await post("/create");
		signIn(second);
		const asked = await post("/join", { friend: leader.steamId });
		expect(asked.response.status).toBe(200);
		expect(asked.data.party).toBeNull();
		expect(
			(await friends()).friends.find(
				(friend) => friend.steamId === leader.steamId
			)?.party
		).toEqual({ members: 1, mode: "request", requested: true });
		signIn(third);
		await post("/join", { friend: leader.steamId });

		signIn(leader);
		const seen = await status();
		expect(seen.party?.inviteMode).toBe("request");
		expect(seen.party?.requests?.map((entry) => entry.steamId)).toEqual([
			second.steamId,
			third.steamId,
		]);
		// Only the leader answers.
		signIn(second);
		expect(
			(await post("/request", { accept: true, steamId: third.steamId }))
				.response.status
		).toBe(404);
		signIn(leader);
		const accepted = await post("/request", {
			accept: true,
			steamId: second.steamId,
		});
		expect(
			accepted.data.party?.members.map((member) => member.steamId)
		).toEqual([leader.steamId, second.steamId]);
		const declined = await post("/request", {
			accept: false,
			steamId: third.steamId,
		});
		expect(declined.data.party?.requests).toEqual([]);
		expect(declined.data.party?.members).toHaveLength(2);
	});

	test("a friend who moved on since they asked is not pulled away", async () => {
		const later = () => setSystemTime(new Date(Date.now() + 5000));
		await settle(leader, { inviteMode: "request" });
		await post("/create");
		signIn(second);
		await post("/join", { friend: leader.steamId });
		const accept = async () => {
			signIn(leader);
			const answer = await post("/request", {
				accept: true,
				steamId: second.steamId,
			});
			signIn(second);
			return answer;
		};

		// A match was found for them: accepting would drop it.
		later();
		database.seed("renown_server_heartbeats", [heartbeat()]);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		const matched = await accept();
		expect(matched.response.status).toBe(409);
		expect(matched.data.error).toBe(
			"Example Merc 2 has a match right now. Let them in when it is over."
		);
		expect((await status()).queue?.stage).toBe("ready");
		await post("/queue/leave");

		// They are in a squad with someone else by now.
		later();
		signIn(third);
		const code = (await post("/create")).data.party?.code;
		signIn(second);
		await post("/join", { code });
		const taken = await accept();
		expect(taken.response.status).toBe(409);
		expect(taken.data.error).toBe("Example Merc 2 is in another party now.");
		expect(
			(await status()).party?.members.map((member) => member.steamId)
		).toEqual([third.steamId, second.steamId]);

		// Free again: the same request still lets them in.
		await post("/leave");
		const accepted = await accept();
		expect(accepted.response.status).toBe(200);
		expect(accepted.data.party?.members).toHaveLength(2);
	});

	test("invite only refuses the friends list, not the link or an invite", async () => {
		await settle(leader, { inviteMode: "invite_only" });
		const code = (await post("/create")).data.party?.code;
		signIn(second);
		const refused = await post("/join", { friend: leader.steamId });
		expect(refused.response.status).toBe(403);
		expect(refused.data.error).toBe(
			"That party is invite only. Ask for an invite or the invite link."
		);
		expect((await post("/join", { code })).response.status).toBe(200);
		signIn(leader);
		await post("/invite", { steamId: third.steamId });
		signIn(third);
		expect(
			(await post("/join", { friend: leader.steamId })).response.status
		).toBe(200);
	});

	test("a merc who ignores invites never gets one", async () => {
		await settle(second, { ignoreInvites: true });
		signIn(leader);
		await post("/create");
		expect(
			(await friends()).friends.find(
				(friend) => friend.steamId === second.steamId
			)?.takesInvites
		).toBe(false);
		const sent = await post("/invite", { steamId: second.steamId });
		expect(sent.response.status).toBe(200);
		expect(sent.data.party?.pending).toEqual([]);
		signIn(second);
		expect((await status()).invites).toEqual([]);
	});

	test("only a Steam friend's party can be joined from the list", async () => {
		signIn(leader);
		await post("/create");
		signIn(second);
		steam.friends = [third.steamId];
		expect(
			(await post("/join", { friend: leader.steamId })).response.status
		).toBe(403);
	});
});
