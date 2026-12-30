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

// Free-for-all Expeditions through the API: a 30-merc server reports, the
// server list shows it, Join now seats a merc at once, and a merc's session is
// kept. What an older plugin says of threat and robots at once is taken and
// dropped (#147). Example servers and mercs only.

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
		sequence: Date.now() + sequence,
		serverId: SERVER,
		status: "live",
		syncedAt: new Date().toISOString(),
		...fields,
	});
}

describe("a 30-merc Expedition server", () => {
	function stored() {
		return database
			.documents("renown_server_heartbeats")
			.find((row) => row.serverId === SERVER);
	}

	test("its heartbeat is kept", async () => {
		expect((await heartbeat()).status).toBe(202);
		expect(stored()).toMatchObject({ maxPlayers: 30, players: 12 });
	});

	test("an older plugin's threat and robots at once are dropped, not refused", async () => {
		const response = await heartbeat({ robotsAtOnce: 20, threat: 7 });
		expect(response.status).toBe(202);
		const row = stored();
		expect(row).toMatchObject({ players: 12 });
		expect(row).not.toHaveProperty("robotsAtOnce");
		expect(row).not.toHaveProperty("threat");
	});

	test("the server list reads no inventory, stats or contracts", async () => {
		const read: unknown[] = [];
		const db = {
			collection: (name: string) => {
				const collection = database.collection(name);
				return {
					...collection,
					find: (filter: Record<string, unknown>, options?: unknown) => {
						if (name === "renown_server_progress") {
							read.push(options);
						}
						return collection.find(filter);
					},
				};
			},
		};
		await Effect.runPromise(
			readActivityServers.pipe(
				Effect.provideService(
					Database,
					Database.of({
						run: (query) =>
							Effect.promise(() =>
								query(db as unknown as Parameters<typeof query>[0])
							),
					})
				)
			)
		);
		expect(read).toEqual([
			{ projection: { map: 1, mode: 1, serverId: 1, steamId: 1 } },
		]);
	});

	test("the server list shows where it runs", async () => {
		await heartbeat();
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
	test("its sync keeps the session row, without an older plugin's peak threat", async () => {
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
			runId: "mvm_bigrock-s1764547200",
			wave: 6,
		});
		expect(row).not.toHaveProperty("peakThreat");
	});
});
