import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { type QueueStatus } from "@renown/game-data";
import { Effect } from "effect";

import {
	database,
	mercs,
	request,
	resetPartyTest,
	restorePartyTest,
	send,
	signIn,
	syncToken,
} from "./party-test-harness";
import { startingXp } from "./test-helpers/sync-payload";

// After the harness has mocked the database and settings.
const { Database } = await import("./services/database");
const { readActivityServers } = await import("./store");

// Free-for-all Expeditions through the API: a 30-merc server reports its
// threat, the server list shows it, Join now seats a merc at once, and a
// merc's session reports its peak threat. Example servers and mercs only.

beforeEach(() => resetPartyTest());
afterAll(() => restorePartyTest());

const SERVER = "expeditions-01";
let sequence = 0;

function asGameServer(path: string, body: unknown) {
	return request(path, {
		body: JSON.stringify(body),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

function heartbeat(fields: Record<string, unknown> = {}) {
	sequence += 1;
	return asGameServer("/api/renown/server-heartbeat", {
		connectAddress: "203.0.113.20:27015",
		label: SERVER,
		location: "nbg1",
		map: "mvm_bigrock",
		maxPlayers: 30,
		missionId: "mvm_bigrock",
		mode: "expedition",
		players: 12,
		playlistId: "expeditions",
		robotsAtOnce: 20,
		sequence: Date.now() + sequence,
		serverId: SERVER,
		status: "live",
		syncedAt: new Date().toISOString(),
		threat: 7,
		...fields,
	});
}

describe("a 30-merc Expedition server", () => {
	test("its heartbeat is kept with threat and robots at once", async () => {
		expect((await heartbeat()).status).toBe(202);
		const stored = database
			.documents("renown_server_heartbeats")
			.find((row) => row.serverId === SERVER);
		expect(stored).toMatchObject({
			maxPlayers: 30,
			players: 12,
			robotsAtOnce: 20,
			threat: 7,
		});
	});

	test("an older plugin's heartbeat without threat still counts", async () => {
		// JSON leaves undefined fields out: the report an older plugin sends.
		const response = await heartbeat({
			robotsAtOnce: undefined,
			threat: undefined,
		});
		expect(response.status).toBe(202);
		const stored = database
			.documents("renown_server_heartbeats")
			.find((row) => row.serverId === SERVER);
		expect(stored?.threat).toBeNull();
	});

	test("the server list shows its threat and where it runs", async () => {
		await heartbeat({ threat: 9 });
		const servers = await Effect.runPromise(
			readActivityServers.pipe(
				Effect.provideService(
					Database,
					Database.of({
						run: (query) =>
							Effect.promise(() =>
								query(database as unknown as Parameters<typeof query>[0])
							),
					})
				)
			)
		);
		expect(servers.find((server) => server.id === SERVER)).toMatchObject({
			connectAddress: "203.0.113.20:27015",
			location: "nbg1",
			maxPlayers: 30,
			playlistId: "expeditions",
			threat: 9,
		});
	});
});

describe("Join now on Expeditions", () => {
	test("POST /api/renown/queue answers at once with the server and its connect string", async () => {
		// A team of 6 unless the day rolls Big Squad: 3 mercs leave room.
		await heartbeat({ maxPlayers: 6, players: 3 });
		const [merc] = mercs;
		if (!merc) {
			throw new Error("no example merc");
		}
		signIn(merc);
		const response = await send("/api/renown/queue", "POST", {
			playlistId: "expeditions",
		});
		expect(response.status).toBe(200);
		const answer = (await response.json()) as QueueStatus;
		expect(answer.ticket?.stage).toBe("ready");
		expect(answer.ticket?.match).toMatchObject({
			connectAddress: "203.0.113.20:27015",
			serverId: SERVER,
		});
	});
});

describe("a merc's session", () => {
	test("its sync keeps the peak threat on the session row", async () => {
		const [merc] = mercs;
		const response = await asGameServer("/api/renown/server-sync", {
			contracts: [],
			map: "mvm_bigrock",
			mode: "expedition",
			playlistId: "expeditions",
			run: {
				completed: false,
				ducksEarned: 1,
				durationSeconds: 900,
				missionId: "mvm_bigrock",
				peakThreat: 11,
				runId: "mvm_bigrock-s1764547200",
				stars: 1,
				wave: 6,
				waveStars: [0, 0, 0, 0, 1, 1],
			},
			sequence: 1,
			serverId: SERVER,
			stats: {},
			steamId: merc?.steamId,
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		});
		expect(response.status).toBe(202);
		const row = database
			.documents("renown_run_sessions")
			.find((entry) => entry.steamId === merc?.steamId);
		expect(row).toMatchObject({
			peakThreat: 11,
			runId: "mvm_bigrock-s1764547200",
			wave: 6,
		});
	});
});
