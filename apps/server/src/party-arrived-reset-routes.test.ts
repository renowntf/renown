import { describe, expect, test } from "bun:test";

import { JOIN_SETTLE_MS } from "./matchmaking";
import {
	arrivals,
	arrive,
	at,
	clockAt,
	liveReport,
	NOW,
	PARTIES,
	pairMatched,
	TICKETS,
} from "./party-arrived-harness";
import {
	database,
	heartbeat,
	leader,
	partyUp,
	post,
	readyUp,
	second,
	signIn,
	status,
	usePartyRoutes,
} from "./party-routes-harness";

// When a member's `arrivedAt` goes back to null: the party leaves the queue
// or is matched again, the member leaves the party, the party goes, or the
// server's live match report says the mission ended or the member left the
// server. Example data only: made-up mercs, servers, runs and times.

usePartyRoutes();

/** Both members arrived (the leader at NOW, `second` 1 s later). */
async function bothArrived(): Promise<void> {
	await pairMatched();
	await arrive(leader.steamId);
	clockAt(1000);
	await arrive(second.steamId);
}

/**
 * Both arrived, and the mission goes on after both holds were let go: each
 * member's page asked once since, so no ticket is left.
 */
async function onMission(): Promise<void> {
	await bothArrived();
	clockAt(JOIN_SETTLE_MS + 2000);
	signIn(second);
	await status();
	signIn(leader);
	await status();
	expect(database.documents(TICKETS)).toHaveLength(0);
}

const BOTH = () => ({
	[leader.steamId]: at(0),
	[second.steamId]: at(1000),
});
const NOBODY = () => ({
	[leader.steamId]: null,
	[second.steamId]: null,
});

describe("the party leaves the queue or its match", () => {
	test("the party stops its queue", async () => {
		await bothArrived();
		expect(arrivals(await status())).toEqual(BOTH());
		expect((await post("/queue/leave")).response.status).toBe(200);
		expect(arrivals(await status())).toEqual(NOBODY());
	});

	test("a member leaves while the party still holds its slots", async () => {
		await bothArrived();
		signIn(second);
		expect((await post("/leave")).response.status).toBe(200);
		signIn(leader);
		// The match is still theirs, so the others stay arrived.
		expect(arrivals(await status())).toEqual({ [leader.steamId]: at(0) });
	});

	test("the party queues again after the mission it was on", async () => {
		await onMission();
		expect(arrivals(await status())).toEqual(BOTH());
		await readyUp(second);
		const again = await post("/queue");
		expect(again.data.queue?.match?.serverId).toBe("teufort-01");
		expect(arrivals(again.data)).toEqual(NOBODY());
	});

	test("the party is matched again: the old record goes", async () => {
		clockAt(0);
		// No free slot yet: the party waits.
		database.seed("renown_server_heartbeats", [heartbeat({ players: 6 })]);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("searching");
		// A record of an older match of the party on teufort-01.
		await database.collection(PARTIES).updateOne(
			{},
			{
				$set: {
					arrivals: {
						at: { [leader.steamId]: new Date(NOW + 1000) },
						runId: null,
						seen: [],
						serverId: "teufort-01",
					},
				},
			}
		);
		clockAt(2000);
		expect(arrivals(await status())[leader.steamId]).toBe(at(1000));
		database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
		const matched = await status();
		expect(matched.queue?.match?.serverId).toBe("teufort-01");
		expect(arrivals(matched)).toEqual(NOBODY());
	});
});

describe("a member leaves the party, or the party goes", () => {
	test("on a mission, only the member who left loses their arrival", async () => {
		await onMission();
		const code = (await status()).party?.code ?? "";
		signIn(second);
		expect((await post("/leave")).response.status).toBe(200);
		signIn(leader);
		expect(arrivals(await status())).toEqual({ [leader.steamId]: at(0) });
		// Back in the party, the member has not arrived again.
		signIn(second);
		expect((await post("/join", { code })).response.status).toBe(200);
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: at(0),
			[second.steamId]: null,
		});
	});

	test("a party that went leaves nothing for the next one", async () => {
		await onMission();
		signIn(second);
		expect((await post("/leave")).response.status).toBe(200);
		signIn(leader);
		expect((await post("/leave")).response.status).toBe(200);
		expect(database.documents(PARTIES)).toHaveLength(0);
		const made = await post("/create");
		expect(arrivals(made.data)).toEqual({ [leader.steamId]: null });
	});
});

describe("the server's live report: the mission ended or a merc left", () => {
	test("the run was won", async () => {
		await bothArrived();
		await liveReport([leader.steamId, second.steamId]);
		expect(arrivals(await status())).toEqual(BOTH());
		await liveReport([leader.steamId, second.steamId], { phase: "won" });
		expect(arrivals(await status())).toEqual(NOBODY());
	});

	test("the server is on another run", async () => {
		await onMission();
		await liveReport([leader.steamId, second.steamId]);
		expect(arrivals(await status())).toEqual(BOTH());
		await liveReport([leader.steamId, second.steamId], {
			runId: "example-run-2",
		});
		expect(arrivals(await status())).toEqual(NOBODY());
	});

	test("the mission started over by a vote is still the party's match", async () => {
		await onMission();
		const both = [leader.steamId, second.steamId];
		await liveReport(both, { runId: "mvm_example-1764500000" });
		await liveReport(both, { runId: "mvm_example-1764500900" });
		expect(arrivals(await status())).toEqual(BOTH());
		// It goes on under the new run id, and ends with it.
		await liveReport(both, { phase: "setup", runId: "mvm_example-1764500900" });
		expect(arrivals(await status())).toEqual(BOTH());
		await liveReport(both, { phase: "won", runId: "mvm_example-1764500900" });
		expect(arrivals(await status())).toEqual(NOBODY());
	});

	for (const [name, next] of [
		["in setup", { phase: "setup", runId: "mvm_example-1764500900" }],
		["on another map", { runId: "mvm_other-1764500900" }],
	] as const) {
		test(`a new run ${name} ends the party's match`, async () => {
			await onMission();
			const both = [leader.steamId, second.steamId];
			await liveReport(both, { runId: "mvm_example-1764500000" });
			expect(arrivals(await status())).toEqual(BOTH());
			await liveReport(both, next);
			expect(arrivals(await status())).toEqual(NOBODY());
		});
	}

	test("a merc no longer on the server", async () => {
		await onMission();
		await liveReport([leader.steamId, second.steamId]);
		await liveReport([second.steamId]);
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: null,
			[second.steamId]: at(1000),
		});
		// The last merc left: the server says so once with nobody.
		await liveReport([]);
		expect(arrivals(await status())).toEqual(NOBODY());
	});

	test("a merc still picking a team keeps their arrival for JOIN_SETTLE_MS", async () => {
		await bothArrived();
		clockAt(5000);
		await liveReport([leader.steamId]);
		expect(arrivals(await status())).toEqual(BOTH());
		clockAt(1000 + JOIN_SETTLE_MS);
		await liveReport([leader.steamId]);
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: at(0),
			[second.steamId]: null,
		});
	});

	test("a run won before the party came is not theirs: the next one is", async () => {
		await bothArrived();
		await liveReport([], { phase: "won", runId: "example-run-0" });
		await liveReport([leader.steamId, second.steamId], {
			phase: "won",
			runId: "example-run-0",
		});
		expect(arrivals(await status())).toEqual(BOTH());
		await liveReport([leader.steamId, second.steamId], { phase: "setup" });
		expect(arrivals(await status())).toEqual(BOTH());
		await liveReport([leader.steamId, second.steamId], { phase: "won" });
		expect(arrivals(await status())).toEqual(NOBODY());
	});

	test("another server's report changes nothing", async () => {
		await onMission();
		await liveReport([leader.steamId, second.steamId]);
		const elsewhere = { serverId: "expeditions-01" };
		await liveReport([], elsewhere);
		await liveReport([leader.steamId], { ...elsewhere, phase: "won" });
		await liveReport([leader.steamId], {
			...elsewhere,
			runId: "example-run-9",
		});
		expect(arrivals(await status())).toEqual(BOTH());
	});
});
