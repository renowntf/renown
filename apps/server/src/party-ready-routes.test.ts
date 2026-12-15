import { describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	heartbeat,
	leader,
	type mercs,
	partyUp,
	post,
	readyUp,
	second,
	signIn,
	status,
	third,
	usePartyRoutes,
} from "./party-routes-harness";

// Ready up: every member says they are ready before the leader can start the
// queue, and only the leader stops it for everyone (party-ready.ts,
// services/queue-leave.ts). Example data only.

usePartyRoutes();

type Merc = (typeof mercs)[number];

/** One server with room for one merc: a party waits in line. */
function fullServer(): void {
	database.seed("renown_server_heartbeats", [heartbeat({ players: 5 })]);
}

/** One server with room for the party: its match is ready at once. */
function openServer(): void {
	database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
}

function inQueue(): unknown[] {
	return database.documents("renown_queue_tickets").map((doc) => doc._id);
}

/** Who the party answer shows as ready and as in the queue. */
async function shown(viewer: Merc) {
	signIn(viewer);
	const members = (await status()).party?.members ?? [];
	const ids = (key: "queued" | "ready") =>
		members.filter((member) => member[key]).map((member) => member.steamId);
	return { queued: ids("queued"), ready: ids("ready") };
}

/** What these notices tell, by who reads them. */
function notices(kind: string): [unknown, unknown][] {
	return database
		.documents("renown_notifications")
		.filter((doc) => doc.kind === kind)
		.map((doc) => [doc.steamId, doc.body]);
}

/** The leader's party of three in which nobody readied up yet. */
async function party(): Promise<void> {
	signIn(leader);
	const code = (await post("/create")).data.party?.code;
	for (const merc of [second, third]) {
		signIn(merc);
		await post("/join", { code });
	}
	signIn(leader);
}

describe("Ready up", () => {
	test("the leader queues once every member is ready", async () => {
		fullServer();
		await party();
		const nobody = await post("/queue");
		expect(nobody.response.status).toBe(409);
		expect(nobody.error).toBe(
			"Example Merc 2 and Example Merc 3 are not ready. Everyone has to ready up before the party can queue."
		);
		expect(await shown(leader)).toEqual({
			queued: [],
			ready: [leader.steamId],
		});

		await readyUp(second);
		const one = await post("/queue");
		expect(one.response.status).toBe(409);
		expect(one.error).toContain("Example Merc 3 is not ready");
		expect(inQueue()).toEqual([]);

		await readyUp(third);
		expect((await post("/queue")).response.status).toBe(200);
		const everyone = [leader.steamId, second.steamId, third.steamId];
		expect(await shown(third)).toEqual({ queued: everyone, ready: everyone });
	});

	test("a member can take it back, and nobody can ready up for another", async () => {
		fullServer();
		await partyUp(second);
		signIn(second);
		expect(
			(await post("/ready", { ready: false })).data.party?.members.map(
				(member) => member.ready
			)
		).toEqual([true, false]);
		signIn(leader);
		expect((await post("/queue")).response.status).toBe(409);
		expect(
			(await post("/ready", { ready: true, steamId: second.steamId })).response
				.status
		).toBe(400);
		signIn(third);
		expect((await post("/ready", { ready: true })).response.status).toBe(404);
	});

	test("a merc on their own needs no ready up", async () => {
		fullServer();
		signIn(leader);
		expect((await post("/queue")).response.status).toBe(200);
	});

	test("it stays when the leader stops the queue or picks another mission", async () => {
		fullServer();
		await partyUp(second);
		await post("/queue");
		await post("/queue/leave");
		await post("/selection", { entryIds: [], pick: "uncompleted" });
		expect((await shown(leader)).ready).toEqual([
			leader.steamId,
			second.steamId,
		]);
	});

	test("a match that was found uses it up", async () => {
		openServer();
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		expect((await shown(leader)).ready).toEqual([leader.steamId]);
		await post("/queue/leave");
		expect((await post("/queue")).response.status).toBe(409);
	});

	test("a merc who left and came back readies up again", async () => {
		fullServer();
		const code = await partyUp(second);
		setSystemTime(new Date(Date.now() + 1000));
		signIn(second);
		await post("/leave");
		await post("/join", { code });
		expect((await shown(leader)).ready).toEqual([leader.steamId]);
	});
});

describe("Leaving the party's queue", () => {
	test("a member leaves it alone, and the party is told", async () => {
		fullServer();
		await partyUp(second, third);
		await post("/queue");
		signIn(second);
		const left = await post("/queue/leave");
		expect(left.response.status).toBe(200);
		expect(left.data.queue).toBeNull();
		expect(left.data.party?.members).toHaveLength(3);
		expect(inQueue()).toEqual([leader.steamId, third.steamId]);
		expect(await shown(third)).toEqual({
			queued: [leader.steamId, third.steamId],
			ready: [leader.steamId, third.steamId],
		});
		expect((await status()).queue?.stage).toBe("searching");
		const told = "Example Merc 2 left the queue.";
		expect(notices("queue_left")).toEqual([
			[leader.steamId, told],
			[third.steamId, told],
		]);

		// The leader stops it for everyone who is still in line, and the party
		// waits for the member who left before it queues again.
		signIn(leader);
		await post("/queue/leave");
		expect(inQueue()).toEqual([]);
		expect((await post("/queue")).error).toContain(
			"Example Merc 2 is not ready"
		);
	});

	test("the rest keeps its match when a member leaves a ready one", async () => {
		openServer();
		await partyUp(second, third);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		signIn(third);
		await post("/queue/leave");
		expect(inQueue()).toEqual([leader.steamId, second.steamId]);
		signIn(second);
		expect((await status()).queue?.stage).toBe("ready");
	});

	test("the rest stays in line when a member leaves or is removed", async () => {
		fullServer();
		await partyUp(second, third);
		await post("/queue");
		signIn(second);
		await post("/leave");
		expect(inQueue()).toEqual([leader.steamId, third.steamId]);
		signIn(leader);
		expect((await status()).queue?.stage).toBe("searching");
		await post("/kick", { steamId: third.steamId });
		expect(inQueue()).toEqual([leader.steamId]);
		// The one open slot fits the leader alone.
		expect((await status()).queue?.stage).toBe("ready");
		await post("/queue/leave");
		expect(inQueue()).toEqual([]);
	});

	test("the leader leaving the party leaves the others in line", async () => {
		fullServer();
		await partyUp(second, third);
		await post("/queue");
		await post("/leave");
		expect(inQueue()).toEqual([second.steamId, third.steamId]);
		// The new leader can stop it for the party.
		signIn(second);
		await post("/queue/leave");
		expect(inQueue()).toEqual([]);
	});
});
