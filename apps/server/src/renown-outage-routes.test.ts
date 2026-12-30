import { beforeEach, describe, expect, test } from "bun:test";

import {
	collectionReads,
	database,
	defaultPayload,
	downCollections,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Route invariants while the database fails, the bootstrap cache and the
// game server allow-list.

useRenownRoutes();

describe("Renown route invariants", () => {
	beforeEach(resetRouteInvariants);

	test("answers 503, not a crash, when a stored document breaks the code that reads it", async () => {
		const steamId = defaultPayload.steamId;
		database.seed("renown_spell_loadouts", [
			{ _id: steamId, ownedSpellItems: "not a list" },
		]);

		const response = await request(
			`/api/renown/player-config?serverId=teufort-01&steamId=${steamId}`,
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({
			error: "Could not read player config",
		});
	});

	test("keeps the public pages answering with defaults while the database is down", async () => {
		downCollections.add("*");

		const bootstrap = await request("/api/renown/bootstrap");
		expect(bootstrap.status).toBe(200);
		const payload = (await bootstrap.json()) as {
			snapshot: {
				activity: unknown[];
				leaderboards: Record<string, unknown[]>;
			};
		};
		expect(payload.snapshot.activity).toEqual([]);
		expect(Object.keys(payload.snapshot.leaderboards).sort()).toEqual([
			"career",
			"mission",
			"season",
			"wave",
		]);

		for (const path of [
			"/api/renown/playlists",
			"/api/renown/leaderboards?scope=wave",
			"/api/renown/portal",
			"/api/renown/runs",
		]) {
			expect((await request(path)).status).toBe(200);
		}
		const activity = await request("/api/renown/activity");
		expect(await activity.json()).toEqual({ servers: [] });

		setSession({ user: { id: "merc-1", name: "Merc One" } });
		const me = await request("/api/renown/me");
		expect(me.status).toBe(200);
		const profile = await request("/api/renown/profile");
		expect(profile.status).toBe(200);
		expect(await profile.json()).toMatchObject({ displayName: "Merc One" });
	});

	test("answers 503 with the message of the endpoint when a write cannot reach the database", async () => {
		downCollections.add("*");
		const gameServer = { authorization: `Bearer ${syncToken}` };

		const heartbeat = await postJson(
			"/api/renown/server-heartbeat",
			{
				connectAddress: "203.0.113.10:27015",
				label: "Missions 01",
				map: "mvm_rottenburg",
				maxPlayers: 10,
				missionId: "mvm-rottenburg-mission-1",
				mode: "rift",
				players: 3,
				sequence: 1,
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date().toISOString(),
			},
			gameServer
		);
		expect(heartbeat.status).toBe(503);
		expect(await heartbeat.json()).toEqual({
			error: "Could not persist heartbeat",
		});

		const sync = await postJson(
			"/api/renown/server-sync",
			makePayload(),
			gameServer
		);
		expect(sync.status).toBe(503);
		expect(await sync.json()).toEqual({
			error: "Could not persist sync payload",
		});

		const ticket = await postJson(
			"/api/renown/motd-ticket",
			{ serverId: "teufort-01", steamId: defaultPayload.steamId },
			gameServer
		);
		expect(ticket.status).toBe(503);
		expect(await ticket.json()).toEqual({
			error: "Could not create MOTD ticket",
		});

		const playerConfig = await request(
			`/api/renown/player-config?serverId=teufort-01&steamId=${defaultPayload.steamId}`,
			{ headers: gameServer }
		);
		expect(playerConfig.status).toBe(503);

		setSession({ user: { id: "merc-1", name: "Merc One" } });
		const layout = await postJson("/api/renown/profile", {
			badges: [],
			statDisplays: [],
		});
		expect(layout.status).toBe(503);
		expect(await layout.json()).toEqual({
			error: "Could not save profile layout",
		});

		setSession({
			session: { id: "example-session", secondStepAt: null },
			user: { id: "admin-1", name: "Admin", role: "admin" },
		});
		const config = await postJson("/api/renown/admin/config", {});
		expect(config.status).toBe(503);
		// Two-step sign-in can't be checked, so nobody gets in.
		expect(await config.json()).toEqual({
			error: "Two-step sign-in could not be checked. Try again.",
		});
	});

	test("reports a database failure no handler recovers from as a server error", async () => {
		database.seed("account", [
			{
				accountId: defaultPayload.steamId,
				providerId: "steam",
				userId: "merc-1",
			},
		]);
		downCollections.add("renown_server_progress");
		setSession({ user: { id: "merc-1", name: "Merc One" } });

		const portal = await request("/api/renown/portal");
		expect(portal.status).toBe(500);

		const match = await request("/api/renown/match?runId=run-1");
		expect(match.status).toBe(404);
		database.seed("renown_run_sessions", [
			{ runId: "run-1", steamId: defaultPayload.steamId },
		]);
		const unreadable = await request("/api/renown/match?runId=run-1");
		expect(unreadable.status).toBe(503);
		expect(await unreadable.json()).toEqual({
			error: "Could not read match record",
		});
	});

	test("builds the public bootstrap once for a burst of visitors and again after a write", async () => {
		const burst = await Promise.all(
			Array.from({ length: 25 }, () => request("/api/renown/bootstrap"))
		);
		expect(burst.every((response) => response.status === 200)).toBe(true);
		expect(collectionReads.get("renown_game_config")).toBe(1);

		await request("/api/renown/bootstrap");
		expect(collectionReads.get("renown_game_config")).toBe(1);

		setSession({ user: { id: "admin-1", name: "Admin", role: "admin" } });
		const saved = await postJson("/api/renown/admin/config", { version: null });
		expect(saved.status).toBe(202);
		collectionReads.clear();
		await request("/api/renown/bootstrap");
		expect(collectionReads.get("renown_game_config")).toBe(1);
	});

	test("keeps the public bootstrap when a game server reports, and drops it when staff close a server", async () => {
		const gameServer = { authorization: `Bearer ${syncToken}` };
		const beat = (sequence: number) =>
			postJson(
				"/api/renown/server-heartbeat",
				{
					connectAddress: "203.0.113.10:27015",
					label: "Missions 01",
					map: "mvm_rottenburg",
					maxPlayers: 10,
					missionId: "mvm-rottenburg-mission-1",
					mode: "rift",
					players: 3,
					sequence,
					serverId: "teufort-01",
					status: "live",
					syncedAt: new Date().toISOString(),
				},
				gameServer
			);
		const listed = async () => {
			const response = await request("/api/renown/bootstrap");
			const { snapshot } = (await response.json()) as {
				snapshot: { activity: { id: string }[] };
			};
			return snapshot.activity.map((server) => server.id);
		};
		expect((await beat(1)).status).toBe(202);
		expect(await listed()).toEqual(["teufort-01"]);

		expect((await beat(2)).status).toBe(202);
		const synced = await postJson(
			"/api/renown/server-sync",
			makePayload(),
			gameServer
		);
		expect(synced.status).toBe(202);
		collectionReads.clear();
		expect(await listed()).toEqual(["teufort-01"]);
		expect(collectionReads.get("renown_leaderboard_entries")).toBeUndefined();

		// The sync's own row would list the server without its heartbeat.
		database.clear("renown_server_progress");
		setSession({ user: { id: "admin-1", name: "Admin", role: "admin" } });
		const closed = await postJson(
			"/api/renown/admin/servers/teufort-01/access",
			{ allow: [], private: true }
		);
		expect(closed.status).toBe(200);
		expect(await listed()).toEqual([]);
	});

	test("refuses a game server without the sync token or outside the allow-list", async () => {
		const refused: Record<string, string>[] = [
			{},
			{ authorization: "Bearer wrong-token-0123456789012345678901234567890" },
			{ authorization: syncToken },
			{ authorization: `bearer ${syncToken}` },
			{ authorization: `Bearer ${syncToken}x` },
		];
		for (const headers of refused) {
			const response = await request(
				"/api/renown/server-config?serverId=teufort-01",
				{ headers }
			);
			expect(response.status).toBe(503);
		}

		const unknown = await request(
			"/api/renown/server-config?serverId=intruder-01",
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(unknown.status).toBe(403);

		for (const serverId of ["teufort-01", "expeditions-01"]) {
			const known = await request(
				`/api/renown/server-config?serverId=${serverId}`,
				{ headers: { authorization: `Bearer ${syncToken}` } }
			);
			expect(known.status).toBe(200);
		}
	});
});
