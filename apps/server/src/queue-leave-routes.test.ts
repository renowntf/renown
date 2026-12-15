import { describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	heartbeat,
	leader,
	type mercs,
	partyUp,
	post,
	request,
	second,
	signIn,
	status,
	syncToken,
	usePartyRoutes,
} from "./party-routes-harness";

// A queued merc who joins a Renown server straight from TF2 leaves the queue
// (services/queue-leave.ts): the server's live report names who is on it.
// Example data only: the mercs and servers are made up.

usePartyRoutes();

type Merc = (typeof mercs)[number];

const MATCH_SERVER = "teufort-01";
const OTHER_SERVER = "expeditions-01";
const NOW = Date.parse("2026-12-13T08:00:00.000Z");

/** The server of the queue, with this many mercs on it. */
function server(players: number): void {
	database.clear("renown_server_heartbeats");
	database.seed("renown_server_heartbeats", [
		heartbeat({ players, serverId: MATCH_SERVER }),
	]);
}

/** `serverId` reports these mercs on it. */
async function onServer(serverId: string, ...on: Merc[]): Promise<void> {
	const response = await request("/api/renown/server-live", {
		body: JSON.stringify({
			connectAddress: "203.0.113.10:27017",
			ducksEarned: 0,
			label: serverId,
			map: "mvm_decoy",
			maxPlayers: 6,
			missionId: "",
			mode: "rift",
			phase: "setup",
			players: on.map((merc, index) => ({
				alive: true,
				bot: false,
				classId: "soldier",
				credits: 0,
				damage: 0,
				healing: 0,
				name: merc.name,
				steamId: merc.steamId,
				support: 0,
				tankDamage: 0,
				uid: index + 1,
			})),
			runId: "run-example",
			serverId,
			startedAt: new Date(Date.now() - 30_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 1,
			waveStars: [],
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
}

function inQueue(): unknown[] {
	return database.documents("renown_queue_tickets").map((doc) => doc._id);
}

function notices(): [unknown, unknown][] {
	return database
		.documents("renown_notifications")
		.filter((doc) => doc.kind === "queue_left")
		.map((doc) => [doc.steamId, doc.body]);
}

const later = (ms: number) => setSystemTime(new Date(NOW + ms));

describe("A queued merc who joins a server from the game", () => {
	test("leaves the queue, the party is told, and no match is made for them", async () => {
		later(0);
		server(5);
		await partyUp(second);
		await post("/queue");
		later(5000);
		await onServer(OTHER_SERVER, second);
		expect(inQueue()).toEqual([leader.steamId]);
		expect(notices()).toEqual([
			[leader.steamId, "Example Merc 2 joined a server and left the queue."],
			[second.steamId, "You joined a Renown server, so you left the queue."],
		]);

		// Room on the queue's server: the match is for the leader alone.
		server(2);
		signIn(leader);
		expect((await status()).queue?.stage).toBe("ready");
		signIn(second);
		const playing = await status();
		expect(playing.queue).toBeNull();
		expect(playing.party?.members.map((member) => member.queued)).toEqual([
			true,
			false,
		]);
		// A later report of the same merc tells nobody again.
		await onServer(OTHER_SERVER, second);
		expect(notices()).toHaveLength(2);
	});

	test("keeps the match when it is the server the queue sent them to", async () => {
		later(0);
		server(2);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		later(5000);
		await onServer(MATCH_SERVER, leader);
		expect(inQueue()).toEqual([leader.steamId]);
		expect(notices()).toEqual([]);
	});

	test("loses a match that was ready on another server", async () => {
		later(0);
		server(2);
		signIn(leader);
		await post("/queue");
		later(5000);
		await onServer(OTHER_SERVER, leader);
		expect(inQueue()).toEqual([]);
	});

	test("may queue for the next match while still on a server", async () => {
		later(0);
		server(6);
		await onServer(OTHER_SERVER, leader);
		later(2000);
		signIn(leader);
		await post("/queue");
		for (const at of [10_000, 60_000, 110_000, 170_000]) {
			later(at);
			await onServer(OTHER_SERVER, leader);
		}
		expect(inQueue()).toEqual([leader.steamId]);
		// Another server is a new game they joined on their own.
		later(175_000);
		await onServer(MATCH_SERVER, leader);
		expect(inQueue()).toEqual([]);
	});

	test("leaves the queue when they come back to a server they had left", async () => {
		later(0);
		server(6);
		await onServer(OTHER_SERVER, leader);
		later(2000);
		signIn(leader);
		await post("/queue");
		later(10_000);
		await onServer(OTHER_SERVER);
		later(180_000);
		await onServer(OTHER_SERVER, leader);
		expect(inQueue()).toEqual([]);
	});
});
