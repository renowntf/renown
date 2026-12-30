import { beforeEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";

import {
	activityResponseSchema,
	database,
	downCollections,
	postJson,
	request,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import type { AppEnv } from "./http";
import { listenTo } from "./test-helpers/listen-mongo";
import { createRequests } from "./test-helpers/route-app";

// After the harness: it sets the environment this module reads as it loads.
const { registerHeartbeatRoute } = await import(
	"./routes/game-server-heartbeat"
);

// Route invariants of game server heartbeats and the playlist schedule.

useRenownRoutes();

describe("Renown route invariants", () => {
	beforeEach(resetRouteInvariants);

	test("groups fresh activity heartbeats into one server session and ignores stale heartbeats", async () => {
		const fresh = new Date(Date.now() - 30_000);
		const stale = new Date(Date.now() - 181_000);
		database.seed("renown_server_progress", [
			{
				map: "mvm_rottenburg",
				mode: "rift",
				serverId: "missions-01",
				steamId: "76561198000000001",
				syncedAt: fresh,
			},
			{
				map: "mvm_rottenburg",
				mode: "rift",
				serverId: "missions-01",
				steamId: "76561198000000002",
				syncedAt: fresh,
			},
			{
				map: "mvm_mannworks",
				mode: "expedition",
				serverId: "expeditions-01",
				steamId: "76561198000000003",
				syncedAt: fresh,
			},
			{
				map: "mvm_coaltown",
				mode: "rift",
				serverId: "stale-01",
				steamId: "76561198000000004",
				syncedAt: stale,
			},
		]);

		const response = await request("/api/renown/activity");
		expect(response.status).toBe(200);
		const data = activityResponseSchema.parse(await response.json());

		expect(data.servers.map((server) => server.id)).toEqual([
			"missions-01",
			"expeditions-01",
		]);
		const missionSession = data.servers.find(
			(server) => server.id === "missions-01"
		);
		expect(missionSession).toMatchObject({
			mapId: "mvm_rottenburg",
			maxPlayers: 6,
			mode: "rift",
			players: 2,
			status: "live",
		});
		expect(missionSession?.members).toHaveLength(2);
		expect(data.servers.some((server) => server.id === "stale-01")).toBe(false);
	});

	test("stores a server heartbeat and exposes its live operation state", async () => {
		const syncedAt = new Date().toISOString();
		const heartbeat = {
			connectAddress: "expeditions.example.test:27015",
			label: "Expeditions · Chicago",
			map: "mvm_ghost_town",
			maxPlayers: 10,
			missionId: "caliginous-caper",
			mode: "expedition",
			players: 3,
			sequence: 1,
			serverId: "teufort-01",
			status: "live",
			syncedAt,
		};
		const accepted = await postJson("/api/renown/server-heartbeat", heartbeat, {
			authorization: `Bearer ${syncToken}`,
		});
		expect(accepted.status).toBe(202);

		const activityResponse = await request("/api/renown/activity");
		const activity = activityResponseSchema.parse(
			await activityResponse.json()
		);
		expect(activity.servers).toHaveLength(1);
		expect(activity.servers[0]).toMatchObject({
			connectAddress: heartbeat.connectAddress,
			label: heartbeat.label,
			mapId: heartbeat.map,
			maxPlayers: heartbeat.maxPlayers,
			mission: heartbeat.missionId,
			mode: heartbeat.mode,
			players: heartbeat.players,
			// No playlist from this plugin: it runs its mode's default one.
			serverType: "expeditions",
			status: heartbeat.status,
		});

		const stale = await postJson(
			"/api/renown/server-heartbeat",
			{ ...heartbeat, sequence: 1 },
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(stale.status).toBe(409);
	});

	test("the list says how many slots a server holds, never for whom", async () => {
		const gone = ["76561198000000011", "76561198000000012"];
		const heartbeat = {
			connectAddress: "expeditions.example.test:27015",
			crewHeld: gone,
			crewHeldUntil: new Date(Date.now() + 120_000).toISOString(),
			label: "Expeditions | Chicago",
			map: "mvm_ghost_town",
			maxPlayers: 10,
			missionId: "caliginous-caper",
			mode: "expedition",
			players: 8,
			sequence: 1,
			serverId: "teufort-01",
			status: "live",
			syncedAt: new Date().toISOString(),
		};
		const listed = async (fields: Record<string, unknown>) => {
			const accepted = await postJson(
				"/api/renown/server-heartbeat",
				{ ...heartbeat, ...fields },
				{ authorization: `Bearer ${syncToken}` }
			);
			expect(accepted.status).toBe(202);
			const text = await (await request("/api/renown/activity")).text();
			for (const steamId of gone) {
				expect(text).not.toContain(steamId);
			}
			return activityResponseSchema.parse(JSON.parse(text)).servers[0];
		};
		expect(await listed({})).toMatchObject({ heldSlots: 2, players: 8 });
		// The server let go of them: the field is gone, as on an older API.
		const free = await listed({
			crewHeld: undefined,
			crewHeldUntil: undefined,
			sequence: 2,
		});
		expect(free).not.toHaveProperty("heldSlots");
	});

	test("the list counts the slots the queue holds and nobody took yet", async () => {
		const [both, sent, dropped] = [
			"76561198000000011",
			"76561198000000012",
			"76561198000000013",
		];
		let sequence = 0;
		const listed = async (players: number) => {
			sequence += 1;
			const accepted = await postJson(
				"/api/renown/server-heartbeat",
				{
					connectAddress: "expeditions.example.test:27015",
					crewHeld: [both, dropped],
					crewHeldUntil: new Date(Date.now() + 120_000).toISOString(),
					label: "Expeditions | Chicago",
					map: "mvm_ghost_town",
					maxPlayers: 10,
					missionId: "caliginous-caper",
					mode: "expedition",
					players,
					sequence,
					serverId: "teufort-01",
					status: "live",
					syncedAt: new Date().toISOString(),
				},
				{ authorization: `Bearer ${syncToken}` }
			);
			expect(accepted.status).toBe(202);
			const text = await (await request("/api/renown/activity")).text();
			for (const steamId of [both, sent, dropped]) {
				expect(text).not.toContain(steamId);
			}
			return activityResponseSchema.parse(JSON.parse(text)).servers[0];
		};
		const holds = (expiresAt: Date) =>
			database.seed("renown_queue_tickets", [
				...[both, sent].map((_id) => ({
					_id,
					match: { expiresAt, playersAtHold: 5, serverId: "teufort-01" },
				})),
				{
					_id: "76561198000000014",
					match: { expiresAt, playersAtHold: 0, serverId: "expeditions-02" },
				},
			]);

		// Two by the queue and two for the crew, one merc in both.
		holds(new Date(Date.now() + 60_000));
		expect(await listed(5)).toMatchObject({ heldSlots: 3, players: 5 });
		// One of the queue's mercs arrived.
		expect(await listed(6)).toMatchObject({ heldSlots: 2, players: 6 });
		// The queue's holds ran out: the crew's stay.
		holds(new Date(Date.now() - 1000));
		expect(await listed(5)).toMatchObject({ heldSlots: 2 });
		// The queue cannot be read: the list still answers.
		downCollections.add("renown_queue_tickets");
		expect(await listed(5)).toMatchObject({ heldSlots: 2 });
	});

	test("takes the reports of a restarted game server whose counter starts over", async () => {
		const before = Date.now() - 20_000;
		const heartbeat = {
			connectAddress: "missions.example.test:27015",
			label: "Missions · Chicago",
			map: "mvm_rottenburg",
			maxPlayers: 6,
			missionId: "rottenburg-advanced",
			mode: "rift",
			players: 0,
			playlistId: "missions",
			sequence: 40,
			serverId: "teufort-01",
			status: "quiet",
			syncedAt: new Date(before).toISOString(),
		};
		const auth = { authorization: `Bearer ${syncToken}` };
		expect(
			(await postJson("/api/renown/server-heartbeat", heartbeat, auth)).status
		).toBe(202);

		// The plugin reloads (a restart, a switch of playlist) and counts from
		// 1 again, on the mission the queue ordered.
		const restarted = await postJson(
			"/api/renown/server-heartbeat",
			{
				...heartbeat,
				map: "mvm_decoy",
				missionId: "decoy-advanced",
				sequence: 1,
				syncedAt: new Date().toISOString(),
			},
			auth
		);
		expect(restarted.status).toBe(202);
		expect(database.documents("renown_server_heartbeats")).toMatchObject([
			{ map: "mvm_decoy", sequence: 1, serverId: "teufort-01" },
		]);

		// A report taken before the restart that arrives late is still stale.
		const late = await postJson(
			"/api/renown/server-heartbeat",
			{
				...heartbeat,
				sequence: 41,
				syncedAt: new Date(before + 1000).toISOString(),
			},
			auth
		);
		expect(late.status).toBe(409);
		expect(database.documents("renown_server_heartbeats")).toMatchObject([
			{ map: "mvm_decoy", sequence: 1 },
		]);
	});

	test("makes sure of one row per server before the first write, and only then", async () => {
		// An API that just started: no heartbeat came in yet.
		const app = new Hono<AppEnv>();
		registerHeartbeatRoute(app);
		const started = createRequests(app);
		const beat = (sequence: number) =>
			started.postJson(
				"/api/renown/server-heartbeat",
				{
					connectAddress: "missions.example.test:27015",
					label: "Missions · Chicago",
					map: "mvm_rottenburg",
					maxPlayers: 6,
					missionId: "rottenburg-advanced",
					mode: "rift",
					players: 0,
					sequence,
					serverId: "teufort-01",
					status: "quiet",
					syncedAt: new Date().toISOString(),
				},
				{ authorization: `Bearer ${syncToken}` }
			);
		const asked = listenTo(database);
		const built = () =>
			asked.indexes.filter((name) => name === "renown_server_heartbeats");
		try {
			// Without its index nothing is written, and the next one tries again.
			downCollections.add("renown_server_heartbeats");
			expect((await beat(1)).status).toBe(503);
			downCollections.clear();
			expect(database.documents("renown_server_heartbeats")).toHaveLength(0);

			expect((await beat(2)).status).toBe(202);
			expect(built()).toHaveLength(1);
			expect((await beat(3)).status).toBe(202);
			expect(built()).toHaveLength(1);
		} finally {
			asked.stop();
		}
		expect(database.documents("renown_server_heartbeats")).toMatchObject([
			{ sequence: 3, serverId: "teufort-01" },
		]);
	});

	test("keeps the report of a server on a playlist this build does not know", async () => {
		const accepted = await postJson(
			"/api/renown/server-heartbeat",
			{
				connectAddress: "expeditions.example.test:27015",
				label: "Expeditions · Chicago",
				map: "mvm_ghost_town",
				maxPlayers: 10,
				missionId: "caliginous-caper",
				mode: "expedition",
				players: 2,
				playlistId: "a_later_playlist",
				playlists: "missions,expeditions,a_later_playlist",
				sequence: 1,
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date().toISOString(),
			},
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(accepted.status).toBe(202);
		expect(database.documents("renown_server_heartbeats")).toMatchObject([
			{ playlistId: null, serverId: "teufort-01" },
		]);
	});

	test("serves the public playlist schedule", async () => {
		const response = await request("/api/renown/playlists");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const data = (await response.json()) as {
			modifiers: { id: string }[];
			playlists: {
				current: { endsAt: string; entries: { mapId: string }[] };
				next: { startsAt: string };
				playlist: { id: string };
			}[];
		};
		expect(data.playlists.map((state) => state.playlist.id)).toEqual([
			"missions",
			"expeditions",
			"blitz",
			"elite",
			"raid",
			"escort",
			"invasion",
			"gauntlet",
			"civilian",
			"fort",
		]);
		for (const state of data.playlists) {
			expect(state.current.entries.length).toBeGreaterThan(0);
			expect(state.next.startsAt).toBe(state.current.endsAt);
		}
		expect(data.modifiers.length).toBeGreaterThan(0);
	});
});
