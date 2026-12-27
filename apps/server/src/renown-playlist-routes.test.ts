import { beforeEach, describe, expect, test } from "bun:test";
import {
	DEFAULT_ADMIN_CONFIG,
	type ModifierId,
	MODIFIERS,
	modifiersForMission,
	type PlaylistEntry,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	workshopMissionContractId,
} from "@renown/game-data";

import {
	activityResponseSchema,
	database,
	defaultRun,
	findLeaderboardEntry,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Route invariants of playlist servers: what they run, Workshop maps,
// which boards their runs reach and which servers may report.

useRenownRoutes();

describe("Renown route invariants", () => {
	beforeEach(resetRouteInvariants);

	test("tells a playlist server what to run now and what to load next", async () => {
		const schedule = (await (
			await request("/api/renown/playlists")
		).json()) as {
			playlists: {
				current: { entries: PlaylistEntry[]; modifiers: ModifierId[] };
				playlist: { id: string };
			}[];
		};
		const blitz = schedule.playlists.find(
			(state) => state.playlist.id === "blitz"
		);
		const first = blitz?.current.entries[0];
		const second = blitz?.current.entries[1];
		expect(first && second).toBeTruthy();

		// A server on today's plugin build: it names every modifier it runs.
		const runs = MODIFIERS.map((modifier) => modifier.id).join(",");
		const inWindow = await request(
			`/api/renown/playlists/blitz/server?map=${first?.mapId}&popfile=${first?.popfile}&modifiers=${runs}`
		);
		expect(inWindow.status).toBe(200);
		expect(inWindow.headers.get("cache-control")).toBe("no-store");
		const now = (await inWindow.json()) as Record<string, unknown> & {
			modifiers: string[];
			next: { mapId: string; popfile: string };
		};
		expect(now).toMatchObject({
			inWindow: true,
			mode: "rift",
			playlistId: "blitz",
			popfile: first?.popfile,
			startWave: first?.startWave,
		});
		expect(now.startWave).toBeGreaterThan(1);
		// The window's one modifier; a Bot Multiplier at this mission's level.
		expect(now.modifiers).toEqual(
			modifiersForMission(
				blitz?.current.modifiers ?? [],
				first?.botMultiplier
			)
		);
		expect(now.modifierCsv).toBe(now.modifiers.join(","));
		expect(now.next).toMatchObject({
			mapId: second?.mapId,
			popfile: second?.popfile,
		});
		expect(now.windowEndsInSeconds).toBeGreaterThan(0);
		expect(now.windowEndsInSeconds).toBeLessThanOrEqual(7200);

		const outside = (await (
			await request("/api/renown/playlists/blitz/server?map=pl_nowhere")
		).json()) as Record<string, unknown> & { next: { mapId: string } };
		expect(outside).toMatchObject({
			inWindow: false,
			popfile: null,
			startWave: 1,
		});
		expect(outside.next.mapId).toBe(first?.mapId as string);

		const expedition = (await (
			await request("/api/renown/playlists/expeditions/server")
		).json()) as { mode: string; next: { mode: string } };
		expect(expedition.next.mode).toBe("expedition");

		expect(
			(await request("/api/renown/playlists/deathmatch/server")).status
		).toBe(404);
		expect(
			(await request("/api/renown/playlists/blitz/server?map=../etc")).status
		).toBe(400);
	});

	test("tells no server about a Bot Multiplier it does not name", async () => {
		type Window = {
			entries: { botMultiplier?: string | null }[];
			modifiers: string[];
		};
		const data = (await (await request("/api/renown/playlists")).json()) as {
			modifiers: { id: string }[];
			playlists: { current: Window; next: Window; playlist: { id: string } }[];
		};
		const isBots = (id: string) => id.startsWith("bots_");
		expect(data.modifiers.filter(({ id }) => isBots(id))).toHaveLength(9);
		for (const state of data.playlists) {
			for (const window of [state.current, state.next]) {
				if (window.modifiers.some(isBots)) {
					continue;
				}
				// A mission has a level only in a window that rolled one.
				for (const entry of window.entries) {
					expect(entry.botMultiplier ?? null).toBeNull();
				}
			}
			const server = await request(
				`/api/renown/playlists/${state.playlist.id}/server`
			);
			if (server.status === 200) {
				const answer = (await server.json()) as { modifiers: string[] };
				expect(answer.modifiers.filter(isBots)).toEqual([]);
			}
		}
	});

	test("hides playlists an admin turned off", async () => {
		database.seed("renown_game_config", [
			{ _id: "current", enabledPlaylistIds: ["missions"] },
		]);
		const data = (await (await request("/api/renown/playlists")).json()) as {
			playlists: { playlist: { id: string } }[];
		};
		expect(data.playlists.map((state) => state.playlist.id)).toEqual([
			"missions",
		]);
		expect((await request("/api/renown/playlists/blitz/server")).status).toBe(
			404
		);
	});

	test("a Workshop map in the rotation reaches game servers with its Workshop id, mission and contract", async () => {
		// The shortest mission of the first Workshop map: Workshop missions
		// have fewer than the eight waves the old rule asked for.
		const [map] = WORKSHOP_MAPS;
		if (!map) {
			throw new Error("The Workshop catalog is empty");
		}
		const missions = WORKSHOP_MISSIONS.filter(
			(entry) => entry.mapId === map.id
		);
		const mission = [...missions].sort((a, b) => a.waves - b.waves)[0];
		if (!mission) {
			throw new Error("The Workshop map has no mission");
		}
		database.seed("renown_game_config", [
			{
				_id: "current",
				// The season lineups (season-community-maps.ts) stay off, so the
				// rotation is this one mission whatever the date.
				disabledMapIds: WORKSHOP_MAPS.filter((entry) => entry !== map).map(
					(entry) => entry.id
				),
				disabledMissionIds: missions
					.filter((entry) => entry !== mission)
					.map((entry) => entry.popfile),
				enabledMapIds: [map.id],
				enabledMissionIds: [mission.popfile],
				operation: { ...DEFAULT_ADMIN_CONFIG.operation, rotationPool: "stock" },
			},
		]);
		const headers = { authorization: `Bearer ${syncToken}` };

		const answer = (await (
			await request("/api/renown/playlists/missions/server?map=mvm_decoy")
		).json()) as {
			next: { mapId: string; popfile: string; workshopId: string | null };
		};
		expect(answer.next).toMatchObject({
			mapId: map.id,
			popfile: mission.popfile,
			workshopId: map.workshopId,
		});

		const contractId = workshopMissionContractId(mission.popfile);
		const serverConfig = (await (
			await request("/api/renown/server-config?serverId=teufort-01", {
				headers,
			})
		).json()) as { contracts: { id: string }[] };
		expect(
			serverConfig.contracts.filter((contract) => contract.id === contractId)
		).toHaveLength(1);

		const run = {
			...defaultRun,
			completed: true,
			missionId: mission.popfile.replaceAll(/[^a-z0-9_-]/g, "-"),
			waveStars: [2],
		};
		const short = await postJson(
			"/api/renown/server-sync",
			makePayload({
				map: map.id,
				run: { ...run, wave: mission.waves - 1 },
			}),
			headers
		);
		expect(short.status).toBe(400);
		expect(await short.json()).toEqual({
			error: "A completed Mission must report all of its waves",
		});

		const cleared = await postJson(
			"/api/renown/server-sync",
			makePayload({
				contracts: [{ completed: true, id: contractId, progress: 1 }],
				map: map.id,
				run: { ...run, wave: mission.waves },
			}),
			headers
		);
		expect(cleared.status).toBe(202);

		// A map that is in no catalog is still refused.
		const unknown = await postJson(
			"/api/renown/server-sync",
			makePayload({ map: "mvm_not_in_any_catalog", sequence: 2 }),
			headers
		);
		expect(unknown.status).toBe(400);
	});

	test("records which playlist a server runs", async () => {
		const heartbeat = {
			connectAddress: "blitz.example.test:27015",
			label: "Blitz · Example",
			map: "mvm_decoy",
			maxPlayers: 6,
			missionId: "mvm_decoy_advanced",
			mode: "rift",
			players: 2,
			playlistId: "blitz",
			sequence: 1,
			serverId: "teufort-01",
			status: "live",
			syncedAt: new Date().toISOString(),
		};
		const accepted = await postJson("/api/renown/server-heartbeat", heartbeat, {
			authorization: `Bearer ${syncToken}`,
		});
		expect(accepted.status).toBe(202);
		const activity = activityResponseSchema.parse(
			await (await request("/api/renown/activity")).json()
		);
		expect(activity.servers[0]).toMatchObject({
			id: "teufort-01",
			playlistId: "blitz",
		});
		// A playlist this build does not know: the report counts, without it
		// (#347).
		const unknown = await postJson(
			"/api/renown/server-heartbeat",
			{ ...heartbeat, playlistId: "deathmatch", sequence: 2 },
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(unknown.status).toBe(202);
		const later = activityResponseSchema.parse(
			await (await request("/api/renown/activity")).json()
		);
		expect(later.servers).toHaveLength(1);
		expect(later.servers[0]?.playlistId).toBeUndefined();
	});

	test("keeps Blitz runs off the full-run leaderboards", async () => {
		const blitz = await postJson(
			"/api/renown/server-sync",
			makePayload({
				playlistId: "blitz",
				run: { ...defaultRun, completed: true, durationSeconds: 420, wave: 8 },
			}),
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(blitz.status).toBe(202);
		expect(findLeaderboardEntry("mission")).toBeUndefined();
		expect(findLeaderboardEntry("wave")).toBeUndefined();
		expect(database.documents("renown_run_sessions")[0]?.playlistId).toBe(
			"blitz"
		);
	});

	test("keeps Raid and Escort runs off the full-run leaderboards", async () => {
		for (const [index, playlistId] of (["raid", "escort"] as const).entries()) {
			const synced = await postJson(
				"/api/renown/server-sync",
				makePayload({
					mode: "expedition",
					playlistId,
					run: {
						...defaultRun,
						completed: true,
						runId: `objective-run-${index}`,
						wave: 6,
					},
					sequence: index + 1,
				}),
				{ authorization: `Bearer ${syncToken}` }
			);
			expect(synced.status).toBe(202);
		}
		expect(findLeaderboardEntry("mission")).toBeUndefined();
		expect(findLeaderboardEntry("wave")).toBeUndefined();
		expect(
			database.documents("renown_run_sessions").map((row) => row.playlistId)
		).toEqual(["raid", "escort"]);
	});

	test("accepts a server ID from the multi-server allowlist", async () => {
		const heartbeat = {
			connectAddress: "expeditions.example.test:27015",
			label: "Expeditions · Chicago",
			map: "mvm_ghost_town",
			maxPlayers: 10,
			missionId: "caliginous-caper",
			mode: "expedition",
			players: 0,
			sequence: 1,
			serverId: "expeditions-01",
			status: "quiet",
			syncedAt: new Date().toISOString(),
		};

		const response = await postJson("/api/renown/server-heartbeat", heartbeat, {
			authorization: `Bearer ${syncToken}`,
		});

		expect(response.status).toBe(202);
	});

	test("allows a heartbeat sequence to reset after the previous one expires", async () => {
		database.seed("renown_server_heartbeats", [
			{
				sequence: 99,
				serverId: "teufort-01",
				syncedAt: new Date(Date.now() - 181_000),
			},
		]);

		const response = await postJson(
			"/api/renown/server-heartbeat",
			{
				connectAddress: "missions.example.test:27015",
				label: "Missions · Chicago",
				map: "mvm_ghost_town",
				maxPlayers: 10,
				missionId: "doe-drill",
				mode: "rift",
				players: 0,
				sequence: 1,
				serverId: "teufort-01",
				status: "quiet",
				syncedAt: new Date().toISOString(),
			},
			{ authorization: `Bearer ${syncToken}` }
		);

		expect(response.status).toBe(202);
	});
});
