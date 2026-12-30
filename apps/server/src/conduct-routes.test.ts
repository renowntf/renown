import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	heartbeat,
	leader,
	partyUp,
	post,
	request,
	second,
	signIn,
	status,
	syncToken,
	third,
	usePartyRoutes,
} from "./party-routes-harness";

// Queue conduct (game-data conduct.ts) through the party endpoints: missed
// matches, declined matches, what a merc is told, the cooldown ladder, and
// what never counts (a slip, nobody let down, an admin).
// Example data only: the mercs and servers are made up.

usePartyRoutes();

// Admin's queue penalties are off by default while matchmaking is mended
// (#84); these tests are about them, so they turn them on.
beforeEach(() => {
	database.seed("renown_game_config", [
		{ _id: "current", tunables: { party: { queuePenalties: true } } },
	]);
});

const NOW = Date.parse("2026-12-04T08:00:00.000Z");
const MIN = 60_000;
/** Past the 5-minute hold of a match (matchmaking-model.ts MATCH_HOLD_MS). */
const AFTER_HOLD = 6 * MIN;
/** Past the 10-second slip grace of a found match (game-data conduct.ts). */
const PAST_GRACE = 11_000;

/** A live server with room, reporting now. */
function liveServer(players = 2): void {
	database.clear("renown_server_heartbeats");
	database.seed("renown_server_heartbeats", [heartbeat({ players })]);
}

/** The leader queues alone and gets a slot on the live server. */
async function leaderMatched(): Promise<void> {
	liveServer();
	signIn(leader);
	const queued = await post("/queue");
	expect(queued.response.status).toBe(200);
	expect(queued.data.queue?.stage).toBe("ready");
}

/** The leader's match is found PAST_GRACE before `at`, and it is `at` now. */
async function leaderMatchedBefore(at: number): Promise<void> {
	setSystemTime(new Date(at - PAST_GRACE));
	await leaderMatched();
	setSystemTime(new Date(at));
}

/** The leader's site account has the admin role. */
function leaderIsAdmin(): void {
	database.seed("user", [{ _id: leader.id, name: leader.name, role: "admin" }]);
}

/** A game server reports the leader left a run (routes/short-handed.ts). */
function reportLeave(runId: string) {
	return request("/api/renown/server-leaver", {
		body: JSON.stringify({
			reason: "left",
			runId,
			serverId: "teufort-01",
			steamId: leader.steamId,
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

/** The game server says the merc joined (routes/game-server.ts). */
async function arrives(steamId: string): Promise<void> {
	const query = new URLSearchParams({ serverId: "teufort-01", steamId });
	const response = await request(`/api/renown/player-config?${query}`, {
		headers: { authorization: `Bearer ${syncToken}` },
	});
	expect(response.status).toBeLessThan(500);
}

function offences(steamId: string): { reason: string }[] {
	const row = database
		.documents("renown_leavers")
		.find((entry) => entry._id === steamId) as
		| { leaves?: { reason: string }[] }
		| undefined;
	return row?.leaves ?? [];
}

describe("missed matches", () => {
	test("a merc who never joins their held slot missed the match, and is warned", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		setSystemTime(new Date(NOW + AFTER_HOLD));
		liveServer();
		const after = await status();
		expect(after.queue).toBeNull();
		expect(after.conduct).toEqual({
			cooldownUntil: null,
			counts: true,
			line: "You missed a match in the last 24 hours. Next time the queue closes for 5 min.",
			nextCooldownMinutes: 5,
			offences: 1,
		});
		expect(offences(leader.steamId).map((entry) => entry.reason)).toEqual([
			"no_show",
		]);
	});

	test("a merc who joined is not counted", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		await arrives(leader.steamId);
		setSystemTime(new Date(NOW + AFTER_HOLD));
		liveServer(3);
		const after = await status();
		expect(after.conduct?.offences).toBe(0);
		expect(after.conduct?.line).toBeNull();
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("a server that went quiet is not the merc's fault", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		database.clear("renown_server_heartbeats");
		setSystemTime(new Date(NOW + AFTER_HOLD));
		const after = await status();
		expect(after.conduct?.offences).toBe(0);
	});

	test("a server that filled up with strangers is not the merc's fault", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		setSystemTime(new Date(NOW + AFTER_HOLD));
		liveServer(6);
		const after = await status();
		expect(after.conduct?.offences).toBe(0);
	});

	test("a closed browser is judged by the next merc's look", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		setSystemTime(new Date(NOW + AFTER_HOLD));
		liveServer();
		signIn(second);
		await status();
		expect(offences(leader.steamId).map((entry) => entry.reason)).toEqual([
			"no_show",
		]);
		expect(database.documents("renown_queue_tickets")).toEqual([]);
	});
});

describe("declined matches", () => {
	test("leaving the queue once the match is ready declines it", async () => {
		await leaderMatchedBefore(NOW);
		const left = await post("/queue/leave");
		expect(left.response.status).toBe(200);
		expect(left.data.conduct?.line).toBe(
			"You left the queue after a match was found in the last 24 hours. Next time the queue closes for 5 min."
		);
	});

	test("leaving while the queue still searches costs nothing", async () => {
		setSystemTime(new Date(NOW));
		liveServer(6);
		signIn(leader);
		const queued = await post("/queue");
		expect(queued.data.queue?.stage).toBe("searching");
		await post("/queue/leave");
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("only the member who stopped a party's ready match declined it", async () => {
		setSystemTime(new Date(NOW - PAST_GRACE));
		liveServer(0);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		setSystemTime(new Date(NOW));
		await post("/queue/leave");
		expect(offences(leader.steamId).map((entry) => entry.reason)).toEqual([
			"declined",
		]);
		expect(offences(second.steamId)).toEqual([]);
	});

	test("a leader who picks other missions on a ready match declined it", async () => {
		setSystemTime(new Date(NOW - PAST_GRACE));
		liveServer(0);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		setSystemTime(new Date(NOW));
		// The same pick again is no answer to the match: it stays ready.
		const same = await post("/selection", { entryIds: [], pick: "chosen" });
		expect(same.data.queue?.stage).toBe("ready");
		expect(offences(leader.steamId)).toEqual([]);

		const other = await post("/selection", {
			entryIds: [],
			pick: "uncompleted",
		});
		expect(other.data.queue).toBeNull();
		expect(offences(leader.steamId).map((entry) => entry.reason)).toEqual([
			"declined",
		]);
		expect(offences(second.steamId)).toEqual([]);
	});

	test("picking other missions while the queue still searches costs nothing", async () => {
		setSystemTime(new Date(NOW - PAST_GRACE));
		liveServer(6);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("searching");
		setSystemTime(new Date(NOW));
		const other = await post("/selection", {
			entryIds: [],
			pick: "uncompleted",
		});
		expect(other.data.queue).toBeNull();
		expect(offences(leader.steamId)).toEqual([]);
		expect(offences(second.steamId)).toEqual([]);
	});

	test("a member who leaves the party on a ready match declined it", async () => {
		setSystemTime(new Date(NOW - PAST_GRACE));
		liveServer(0);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		setSystemTime(new Date(NOW));
		signIn(second);
		expect((await post("/leave")).response.status).toBe(200);
		expect(offences(second.steamId).map((entry) => entry.reason)).toEqual([
			"declined",
		]);
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("so did a member who went over to another party", async () => {
		setSystemTime(new Date(NOW - PAST_GRACE));
		liveServer(0);
		signIn(third);
		const code = (await post("/create")).data.party?.code;
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		setSystemTime(new Date(NOW));
		signIn(second);
		expect((await post("/join", { code })).response.status).toBe(200);
		expect(offences(second.steamId).map((entry) => entry.reason)).toEqual([
			"declined",
		]);
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("leaving within 10 seconds of the match being found is a slip", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		setSystemTime(new Date(NOW + 9000));
		const left = await post("/queue/leave");
		expect(left.response.status).toBe(200);
		expect(offences(leader.steamId)).toEqual([]);
		expect(left.data.conduct?.line ?? null).toBeNull();
	});

	test("leaving a match nobody else waited on costs nothing", async () => {
		setSystemTime(new Date(NOW - PAST_GRACE));
		liveServer(0);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		setSystemTime(new Date(NOW));
		await post("/queue/leave");
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("leaving a match on a server that went quiet costs nothing", async () => {
		setSystemTime(new Date(NOW - 2 * MIN));
		await leaderMatched();
		// Two minutes later the server has not reported again: it crashed.
		setSystemTime(new Date(NOW));
		expect((await post("/queue/leave")).response.status).toBe(200);
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("a merc who joined the empty server meanwhile was let down", async () => {
		setSystemTime(new Date(NOW - PAST_GRACE));
		liveServer(0);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		setSystemTime(new Date(NOW));
		liveServer(1);
		await post("/queue/leave");
		expect(offences(leader.steamId).map((entry) => entry.reason)).toEqual([
			"declined",
		]);
	});
});

describe("nobody let down", () => {
	test("a match missed on a server nobody was on costs nothing", async () => {
		setSystemTime(new Date(NOW));
		liveServer(0);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		setSystemTime(new Date(NOW + AFTER_HOLD));
		liveServer(0);
		const after = await status();
		expect(after.queue).toBeNull();
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("a run left with nobody else on the server costs nothing", async () => {
		setSystemTime(new Date(NOW));
		liveServer(0);
		const left = await reportLeave("run-1");
		expect(await left.json()).toMatchObject({ counted: false });
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("a run left with others on the server counts", async () => {
		setSystemTime(new Date(NOW));
		liveServer(2);
		const left = await reportLeave("run-1");
		expect(await left.json()).toMatchObject({ counted: true });
	});

	test("a server that went quiet still counts the leave", async () => {
		setSystemTime(new Date(NOW));
		liveServer(0);
		setSystemTime(new Date(NOW + 2 * MIN));
		const left = await reportLeave("run-1");
		expect(await left.json()).toMatchObject({ counted: true });
	});
});

describe("admins", () => {
	test("an admin never gets an offence", async () => {
		leaderIsAdmin();
		await leaderMatchedBefore(NOW);
		await post("/queue/leave");
		setSystemTime(new Date(NOW));
		liveServer(2);
		const left = await reportLeave("run-1");
		expect(await left.json()).toMatchObject({ counted: false });
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("an admin with old offences can queue and sees no warning", async () => {
		setSystemTime(new Date(NOW));
		database.seed("renown_leavers", [
			{
				_id: leader.steamId,
				cooldownUntil: new Date(NOW + 10 * MIN),
				leaves: [
					{ at: new Date(NOW - MIN), key: "a", reason: "declined" },
					{ at: new Date(NOW - MIN), key: "b", reason: "no_show" },
				],
				matchesMissed: 2,
				runsLeft: 0,
				updatedAt: new Date(NOW),
			},
		]);
		leaderIsAdmin();
		liveServer();
		signIn(leader);
		expect((await status()).conduct?.line ?? null).toBeNull();
		expect((await post("/queue")).response.status).toBe(200);
	});

	test("a party with an admin still waits for its member in a cooldown", async () => {
		setSystemTime(new Date(NOW));
		database.seed("renown_leavers", [
			{
				_id: second.steamId,
				cooldownUntil: new Date(NOW + 10 * MIN),
				leaves: [
					{ at: new Date(NOW - MIN), key: "a", reason: "declined" },
					{ at: new Date(NOW - MIN), key: "b", reason: "no_show" },
				],
				matchesMissed: 2,
				runsLeft: 0,
				updatedAt: new Date(NOW),
			},
		]);
		leaderIsAdmin();
		liveServer();
		await partyUp(second);
		const refused = await post("/queue");
		expect(refused.response.status).toBe(403);
		expect(refused.error).toContain("Example Merc 2 is in a queue cooldown");
	});
});

describe("the cooldown ladder", () => {
	test("the second offence closes the queue for 5 minutes, for the party too", async () => {
		await leaderMatchedBefore(NOW);
		await post("/queue/leave");
		await leaderMatchedBefore(NOW + MIN);
		await post("/queue/leave");

		setSystemTime(new Date(NOW + 2 * MIN));
		liveServer();
		const refused = await post("/queue");
		expect(refused.response.status).toBe(403);
		expect(refused.error).toBe(
			"You are in a queue cooldown for leaving or missing matches. The queue opens again in 4 min."
		);
		const mine = await status();
		expect(mine.conduct?.cooldownUntil).toBe(
			new Date(NOW + 6 * MIN).toISOString()
		);
		expect(mine.conduct?.line).toBe(
			"You left the queue after 2 found matches in the last 24 hours. The queue opens again in 4 min."
		);

		// partyUp ends signed in as the leader, who is in the cooldown.
		await partyUp(second);
		const party = await post("/queue");
		expect(party.response.status).toBe(403);
		expect(party.error).toContain("Example Merc 1 is in a queue cooldown");

		setSystemTime(new Date(NOW + 7 * MIN));
		liveServer();
		expect((await post("/queue")).response.status).toBe(200);
	});

	test("leaves reported by game servers climb the same ladder", async () => {
		await leaderMatchedBefore(NOW);
		await reportLeave("run-1");
		await post("/queue/leave");
		const third = (await (await reportLeave("run-2")).json()) as {
			cooldownUntil: string;
		};
		expect(third.cooldownUntil).toBe(new Date(NOW + 15 * MIN).toISOString());
		signIn(leader);
		expect((await status()).conduct?.line).toBe(
			"You left 2 runs mid-way and left the queue after a match was found in the last 24 hours. The queue opens again in 15 min."
		);
	});
});

describe("penalties off (the admin default)", () => {
	beforeEach(() => {
		database.clear("renown_game_config");
	});

	test("a missed match and a left run count nothing", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		setSystemTime(new Date(NOW + AFTER_HOLD));
		liveServer(2);
		expect((await status()).conduct?.line ?? null).toBeNull();
		const left = await reportLeave("run-1");
		expect(await left.json()).toMatchObject({ counted: false });
		expect(offences(leader.steamId)).toEqual([]);
	});

	test("old offences in a cooldown never close the queue", async () => {
		setSystemTime(new Date(NOW));
		database.seed("renown_leavers", [
			{
				_id: leader.steamId,
				cooldownUntil: new Date(NOW + 10 * MIN),
				leaves: [
					{ at: new Date(NOW - MIN), key: "a", reason: "declined" },
					{ at: new Date(NOW - MIN), key: "b", reason: "no_show" },
				],
				matchesMissed: 2,
				runsLeft: 0,
				updatedAt: new Date(NOW),
			},
		]);
		liveServer();
		signIn(leader);
		expect((await status()).conduct?.line ?? null).toBeNull();
		expect((await post("/queue")).response.status).toBe(200);
	});
});
