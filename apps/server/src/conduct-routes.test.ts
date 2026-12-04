import { describe, expect, setSystemTime, test } from "bun:test";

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
	usePartyRoutes,
} from "./party-routes-harness";

// Queue conduct (game-data conduct.ts) through the party endpoints: missed
// matches, declined matches, what a merc is told, and the cooldown ladder.
// Example data only: the mercs and servers are made up.

usePartyRoutes();

const NOW = Date.parse("2026-12-04T08:00:00.000Z");
const MIN = 60_000;
/** Past the 5-minute hold of a match (matchmaking-model.ts MATCH_HOLD_MS). */
const AFTER_HOLD = 6 * MIN;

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
		setSystemTime(new Date(NOW));
		await leaderMatched();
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
		setSystemTime(new Date(NOW));
		liveServer();
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		await post("/queue/leave");
		expect(offences(leader.steamId).map((entry) => entry.reason)).toEqual([
			"declined",
		]);
		expect(offences(second.steamId)).toEqual([]);
	});
});

describe("the cooldown ladder", () => {
	test("the second offence closes the queue for 5 minutes, for the party too", async () => {
		setSystemTime(new Date(NOW));
		await leaderMatched();
		await post("/queue/leave");
		setSystemTime(new Date(NOW + MIN));
		await leaderMatched();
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
		setSystemTime(new Date(NOW));
		const report = (runId: string) =>
			request("/api/renown/server-leaver", {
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
		await report("run-1");
		await leaderMatched();
		await post("/queue/leave");
		const third = (await (await report("run-2")).json()) as {
			cooldownUntil: string;
		};
		expect(third.cooldownUntil).toBe(new Date(NOW + 15 * MIN).toISOString());
		signIn(leader);
		expect((await status()).conduct?.line).toBe(
			"You left 2 runs mid-way and left the queue after a match was found in the last 24 hours. The queue opens again in 15 min."
		);
	});
});
