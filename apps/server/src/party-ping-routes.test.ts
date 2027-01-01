import {
	afterAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";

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
	syncToken,
	resetPartyTest,
	restorePartyTest,
} from "./party-test-harness";
import type { FakeMongoDocument } from "./test-helpers/fake-mongo";

// Ping in the party and the queue. Example data only: the mercs, servers and
// numbers below are made up.

const [leader, second, third] = mercs as [
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
];

/** Each report a new sequence number: the test clock stands still. */
let sequence = 0;

function serverReports(fields: FakeMongoDocument): Promise<Response> {
	sequence += 1;
	return request("/api/renown/server-heartbeat", {
		body: JSON.stringify({
			connectAddress: "203.0.113.5:27015",
			label: "Example Missions",
			map: "mvm_example",
			maxPlayers: 6,
			missionId: "",
			mode: "rift",
			players: 2,
			playlistId: "missions",
			sequence,
			serverId: "teufort-01",
			status: "live",
			syncedAt: new Date().toISOString(),
			...fields,
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

const PING_URL = "https://ping.example.test/renown-ping";

beforeEach(resetPartyTest);
afterAll(restorePartyTest);

describe("Pings", () => {
	test("a report names known regions in ms, once per 10 seconds", async () => {
		signIn(leader);
		await post("/create");
		for (const pings of [{ mars: 20 }, { "eu-central": "20" }]) {
			expect((await post("/ping", { pings })).response.status).toBe(400);
		}
		expect((await post("/ping", {})).response.status).toBe(400);
		// A number out of range is no answer and a fraction is rounded, so one
		// odd reading does not refuse the whole report (regions.ts receivedPing).
		const sent = await post("/ping", {
			pings: {
				"ap-southeast": 2001,
				"eu-central": 32,
				"us-east": null,
				"us-west": 12.5,
			},
		});
		expect(sent.response.status).toBe(200);
		expect(sent.data.party?.members[0]?.pings).toEqual({
			"ap-southeast": null,
			"eu-central": 32,
			"us-east": null,
			"us-west": 13,
		});
		expect(
			(await post("/ping", { pings: { "eu-central": 30 } })).response.status
		).toBe(429);
		setSystemTime(new Date(Date.now() + 10_000));
		expect(
			(await post("/ping", { pings: { "eu-central": 30 } })).response.status
		).toBe(200);
	});

	test("a member's pings go to the party only, and leave with the member", async () => {
		await partyUp(leader, second);
		signIn(second);
		await post("/ping", { pings: { "eu-central": 140, "us-east": 60 } });
		signIn(leader);
		const seen = (await status()).party?.members.find(
			(member) => member.steamId === second.steamId
		);
		expect(seen?.pings).toEqual({ "eu-central": 140, "us-east": 60 });
		// Nobody outside the party sees them.
		signIn(third);
		expect((await status()).party).toBeNull();
		// The time it was made can hold a 140 by itself.
		const { generatedAt, ...lobby } = (await (
			await request("/api/renown/lobby")
		).json()) as Record<string, unknown>;
		expect(generatedAt).toBeString();
		expect(JSON.stringify(lobby)).not.toContain("140");
		// Gone with the member.
		signIn(second);
		await post("/leave");
		const stored = database.documents("renown_parties")[0] as {
			members: { pings?: unknown; steamId: string }[];
		};
		expect(stored.members.map((member) => member.steamId)).toEqual([
			leader.steamId,
		]);
	});

	test("the queue seats the party within each member's own ping limit", async () => {
		database.seed("renown_server_heartbeats", [
			heartbeat({ location: "fsn1", players: 3, serverId: "teufort-01" }),
			heartbeat({
				connectAddress: "203.0.113.6:27015",
				location: "ash",
				pingUrl: PING_URL,
				players: 1,
				serverId: "expeditions-01",
			}),
		]);
		// The third merc has sent no pings yet in this file: no 10 second wait.
		await partyUp(leader, third);
		signIn(third);
		expect(
			(
				await send("/api/renown/matchmaking-settings", "PUT", {
					ignoreInvites: false,
					inviteMode: "freely",
					pingLimit: 120,
				})
			).status
		).toBe(200);
		await post("/ping", { pings: { "eu-central": 140, "us-east": 60 } });
		signIn(leader);
		const queued = await post("/queue", {
			pings: { "eu-central": 30, "us-east": 100 },
		});
		expect(queued.response.status).toBe(200);
		// Europe is fuller, but the third merc pings it at 140, over their 120.
		expect(queued.data.queue?.match).toMatchObject({
			location: "ash",
			pingUrl: PING_URL,
			serverId: "expeditions-01",
		});
		const tickets = database.documents("renown_queue_tickets") as {
			_id: string;
			pingLimit: number | null;
			pings: unknown;
		}[];
		expect(
			Object.fromEntries(
				tickets.map((ticket) => [ticket._id, ticket.pingLimit])
			)
		).toEqual({ [leader.steamId]: null, [third.steamId]: 120 });
		expect(tickets.map((ticket) => ticket.pings)).toContainEqual({
			"eu-central": 30,
			"us-east": 100,
		});
		// The old leader-chosen max ping is gone from the pick.
		expect(
			(await post("/selection", { entryIds: [], maxPing: 120, pick: "chosen" }))
				.response.status
		).toBe(400);
	});

	test("a site without pings queues as before", async () => {
		database.seed("renown_server_heartbeats", [
			heartbeat({ location: "fsn1", players: 3, serverId: "teufort-01" }),
			heartbeat({ location: "ash", players: 1, serverId: "expeditions-01" }),
		]);
		signIn(leader);
		const queued = await post("/queue");
		expect(queued.response.status).toBe(200);
		expect(queued.data.queue?.match?.serverId).toBe("teufort-01");
	});

	test("an honour region is kept apart from the location", async () => {
		expect((await serverReports({ honorRegion: "ap-southeast" })).status).toBe(
			202
		);
		expect(database.documents("renown_server_heartbeats")[0]).toMatchObject({
			honorRegion: "ap-southeast",
			location: null,
		});
		// A region this build does not know never takes the server off the list.
		expect((await serverReports({ honorRegion: "atlantis" })).status).toBe(202);
		expect(database.documents("renown_server_heartbeats")[0]).toMatchObject({
			honorRegion: null,
		});
	});

	test("a heartbeat may say where it runs and how to time its ping", async () => {
		expect(
			(await serverReports({ location: "fsn1", pingUrl: PING_URL })).status
		).toBe(202);
		const stored = database.documents("renown_server_heartbeats")[0];
		expect(stored).toMatchObject({ location: "fsn1", pingUrl: PING_URL });
		// An older plugin sends neither.
		expect((await serverReports({})).status).toBe(202);
	});

	test("an address set wrong costs the server only that address", async () => {
		const storedAs = async (fields: FakeMongoDocument) => {
			expect((await serverReports(fields)).status).toBe(202);
			return database.documents("renown_server_heartbeats")[0];
		};
		for (const pingUrl of ["http://ping.example.test/", `${PING_URL}?x=1`]) {
			expect(await storedAs({ location: "fsn1", pingUrl })).toMatchObject({
				location: "fsn1",
				pingUrl: null,
			});
		}
		const address = "203.0.113.5:27015";
		expect(await storedAs({ connectAddress: ` ${address} ` })).toMatchObject({
			connectAddress: address,
		});
		expect(
			await storedAs({ connectAddress: `steam://connect/${address}` })
		).toMatchObject({ connectAddress: null });
	});
});
