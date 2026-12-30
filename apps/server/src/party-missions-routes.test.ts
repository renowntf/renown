import { describe, expect, setSystemTime, test } from "bun:test";
import { getPlaylistState, type PlaylistEntry } from "@renown/game-data";

import {
	database,
	heartbeat,
	leader,
	missions,
	partyUp,
	post,
	PREPARE_MS,
	request,
	second,
	serverAsks,
	serverOn,
	signIn,
	status,
	syncToken,
	usePartyRoutes,
} from "./party-routes-harness";
import { listenTo } from "./test-helpers/listen-mongo";

usePartyRoutes();

describe("A queue for chosen missions", () => {
	test("an empty server is told to load the mission, then the party is let in", async () => {
		const [running, wanted, other] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		await partyUp(second);
		await post("/selection", {
			entryIds: [wanted.id, other.id],
			pick: "chosen",
		});

		// Before any order the server hears the usual rotation.
		expect((await serverAsks(running)).inWindow).toBe(true);

		const queued = await post("/queue");
		expect(queued.data.queue).toMatchObject({
			entryIds: [wanted.id, other.id],
			etaSeconds: 45,
			match: { connectAddress: null, entryId: wanted.id },
			position: 0,
			stage: "preparing",
		});
		expect(database.documents("renown_server_orders")).toMatchObject([
			{ _id: "teufort-01", entryId: wanted.id, wanted: [wanted.id, other.id] },
		]);

		// Without the sync token the order stays secret and changes nothing.
		const stranger = await serverAsks(running, null);
		expect(stranger.inWindow).toBe(true);
		expect((await serverAsks(running, "wrong-token")).inWindow).toBe(true);

		// The game server asks while it is empty: its map is out, the ordered
		// mission is next.
		const told = await serverAsks(running);
		expect(told.inWindow).toBe(false);
		expect(told.next).toMatchObject({
			mapId: wanted.mapId,
			popfile: wanted.popfile,
		});
		signIn(second);
		expect((await status()).queue?.stage).toBe("preparing");

		// It changed map and asks again from the ordered mission.
		const loaded = await serverAsks(wanted);
		expect(loaded.inWindow).toBe(true);
		// After it, the party's other mission comes next.
		expect(loaded.next.popfile).toBe(other.popfile);

		for (const merc of [leader, second]) {
			signIn(merc);
			expect((await status()).queue).toMatchObject({
				etaSeconds: null,
				match: {
					connectAddress: "203.0.113.5:27015",
					entryId: wanted.id,
					serverId: "teufort-01",
				},
				stage: "ready",
			});
		}
	});

	test("an empty server of another playlist is moved over for the party", async () => {
		const [running, wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
		];
		// The servers form one pool: an empty Expeditions server will do.
		database.seed("renown_server_heartbeats", [
			heartbeat({ mode: "expedition", playlistId: "expeditions" }),
		]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		const queued = await post("/queue");
		expect(queued.response.status).toBe(200);
		expect(queued.data.queue?.stage).toBe("preparing");
		expect(database.documents("renown_server_orders")).toMatchObject([
			{ _id: "teufort-01", entryId: wanted.id, playlistId: "missions" },
		]);

		// Asking on its old playlist, it is told to switch.
		const moved = await serverAsks(null, undefined, "expeditions");
		expect(moved.switchPlaylist).toBe("missions");
		expect(moved.inWindow).toBe(false);
		// Without the sync token nothing is said.
		expect((await serverAsks(null, null, "expeditions")).switchPlaylist).toBe(
			null
		);

		// On Missions it loads the ordered mission, then the party is let in.
		const told = await serverAsks(running);
		expect(told.switchPlaylist).toBe(null);
		expect(told.next.popfile).toBe(wanted.popfile);
		expect((await serverAsks(wanted)).inWindow).toBe(true);
		database.seed("renown_server_heartbeats", [serverOn(wanted)]);
		signIn(leader);
		expect((await status()).queue).toMatchObject({
			match: { entryId: wanted.id, serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("a server that runs a chosen mission is joined right away", async () => {
		const [first, wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [
			serverOn(first, { players: 2, serverId: "teufort-01" }),
			serverOn(wanted, {
				connectAddress: "203.0.113.6:27015",
				players: 1,
				serverId: "expeditions-01",
			}),
		]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		const queued = await post("/queue");
		expect(queued.data.queue).toMatchObject({
			match: { entryId: wanted.id, serverId: "expeditions-01" },
			stage: "ready",
		});
		expect(database.documents("renown_server_orders")).toHaveLength(0);
	});

	test("a server that restarts while it loads the mission still lets the party in", async () => {
		const [running, wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
		];
		// The server has reported for a while: its counter is far along.
		database.seed("renown_server_heartbeats", [
			serverOn(running, {
				sequence: 40,
				syncedAt: new Date(Date.now() - 10_000),
			}),
		]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		expect((await post("/queue")).data.queue?.stage).toBe("preparing");
		expect((await serverAsks(running)).next.popfile).toBe(wanted.popfile);

		// It restarts on the ordered mission, and its plugin counts from 1.
		const report = serverOn(wanted);
		const answer = await request("/api/renown/server-heartbeat", {
			body: JSON.stringify({
				...report,
				sequence: 1,
				status: "quiet",
				syncedAt: new Date().toISOString(),
			}),
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(answer.status).toBe(202);
		expect((await status()).queue).toMatchObject({
			match: { entryId: wanted.id, serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("a mission the server never loads sends the party back in line", async () => {
		const [running, wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		expect((await post("/queue")).data.queue?.stage).toBe("preparing");

		setSystemTime(new Date(Date.now() + PREPARE_MS + 1000));
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		const after = await status();
		// The server is not asked for that mission again for a while.
		expect(after.queue).toMatchObject({ match: null, stage: "searching" });
		expect(database.documents("renown_server_orders")).toHaveLength(0);
	});

	test("a mission that leaves the schedule while it loads holds nobody up", async () => {
		// The end of next week's window, clear of the test before.
		const week = getPlaylistState(
			"missions",
			new Date(getPlaylistState("missions", new Date()).current.endsAt)
		);
		const reset = Date.parse(week.current.endsAt);
		const later = week.next.entries.map((entry) => entry.id);
		setSystemTime(new Date(reset - 10_000));
		// A new week drops the first mission of the list and keeps the next.
		const [wanted, running] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
		];
		expect(later).not.toContain(wanted.id);
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		expect((await post("/queue")).data.queue).toMatchObject({
			match: { entryId: wanted.id },
			stage: "preparing",
		});

		// The new week begins: the server is not told to load it any more.
		setSystemTime(new Date(reset + 10_000));
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		// With none of the player's missions left, any mission will do.
		expect((await status()).queue).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
		expect(database.documents("renown_server_orders")).toHaveLength(0);
	});

	test("leaving the queue calls the order off", async () => {
		// Not the mission of the test before: the server is not asked for
		// that one again for a while.
		const [running, , wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		await post("/queue");
		expect(database.documents("renown_server_orders")).toHaveLength(1);
		await post("/queue/leave");
		expect(database.documents("renown_server_orders")).toHaveLength(0);
		expect((await serverAsks(running)).inWindow).toBe(true);
	});

	test("the order goes to whoever still waits for the mission", async () => {
		const [running, , , wanted, other] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		const start = Date.now();
		setSystemTime(new Date(start));
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		await post("/queue");
		signIn(second);
		await post("/selection", {
			entryIds: [other.id, wanted.id],
			pick: "chosen",
		});
		expect((await post("/queue")).data.queue).toMatchObject({
			match: { entryId: wanted.id },
			stage: "preparing",
		});

		// The merc who had it ordered leaves (#792). The server goes on
		// loading, from the same start, and then takes the other's missions.
		setSystemTime(new Date(start + 10_000));
		signIn(leader);
		await post("/queue/leave");
		expect(database.documents("renown_server_orders")).toMatchObject([
			{
				_id: "teufort-01",
				createdAt: new Date(start),
				entryId: wanted.id,
				partyId: `solo:${second.steamId}`,
				wanted: [wanted.id, other.id],
			},
		]);
		expect((await serverAsks(running)).next.mapId).toBe(wanted.mapId);
		signIn(second);
		expect((await status()).queue?.stage).toBe("preparing");

		setSystemTime(new Date(start + 20_000));
		database.seed("renown_server_heartbeats", [serverOn(wanted)]);
		expect((await status()).queue).toMatchObject({
			match: { entryId: wanted.id, serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("an order that was handed on is called off by its new owner", async () => {
		const [running, , , wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		for (const merc of [leader, second]) {
			signIn(merc);
			await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
			expect((await post("/queue")).data.queue?.stage).toBe("preparing");
		}
		signIn(leader);
		await post("/queue/leave");
		expect(database.documents("renown_server_orders")).toHaveLength(1);
		signIn(second);
		await post("/queue/leave");
		expect(database.documents("renown_server_orders")).toHaveLength(0);
		expect((await serverAsks(running)).inWindow).toBe(true);
	});

	test("only uncompleted: missions every member cleared are left out", async () => {
		const [cleared, half, fresh] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		const run = (steamId: string, entry: PlaylistEntry, completed = true) => ({
			completed,
			map: entry.mapId,
			missionId: (entry.popfile ?? "").replace(/[^A-Za-z0-9_-]/g, "-"),
			mode: "rift",
			playlistId: "missions",
			runId: `${steamId}-${entry.id}`,
			stars: completed ? 3 : 0,
			steamId,
			syncedAt: new Date(),
		});
		database.seed("renown_run_sessions", [
			run(leader.steamId, cleared),
			run(second.steamId, cleared),
			run(leader.steamId, half),
			// A run that was lost does not count.
			run(second.steamId, fresh, false),
		]);
		database.seed("renown_server_heartbeats", [heartbeat({ players: 5 })]);
		await partyUp(second);
		const picked = await post("/selection", {
			entryIds: [cleared.id, half.id, fresh.id],
			pick: "uncompleted",
		});
		expect(picked.data.party?.members.map((member) => member.cleared)).toEqual([
			[cleared.id, half.id],
			[cleared.id],
		]);
		expect(picked.data.me.cleared).toEqual([cleared.id, half.id]);

		const queued = await post("/queue");
		// Nobody cleared the third, one member still needs the second.
		expect(queued.data.queue?.entryIds).toEqual([fresh.id, half.id]);

		// With everything cleared the whole pick is queued again.
		await post("/queue/leave");
		await post("/selection", { entryIds: [cleared.id], pick: "uncompleted" });
		expect((await post("/queue")).data.queue?.entryIds).toEqual([cleared.id]);
	});

	test("a look at the party reads every merc's runs side by side, and the settings once", async () => {
		const [cleared] = (await missions()) as [PlaylistEntry];
		await partyUp(second);
		database.seed(
			"renown_run_sessions",
			[leader, second].map(({ steamId }) => ({
				completed: true,
				map: cleared.mapId,
				missionId: (cleared.popfile ?? "").replace(/[^A-Za-z0-9_-]/g, "-"),
				mode: "rift",
				playlistId: "missions",
				runId: `${steamId}-run`,
				stars: 3,
				stats: { kills: 42 },
				steamId,
				syncedAt: new Date(),
			}))
		);
		const asked = listenTo(database);
		try {
			const shown = await status();
			// Still right with only the fields that were asked for.
			expect(shown.party?.members.map((member) => member.cleared)).toEqual([
				[cleared.id],
				[cleared.id],
			]);
			const fields = [
				"completed",
				"map",
				"missionId",
				"mode",
				"playlistId",
				"stars",
				"syncedAt",
			];
			expect(asked.finds("renown_run_sessions")).toEqual([
				{ collection: "renown_run_sessions", fields },
				{ collection: "renown_run_sessions", fields },
			]);
			expect(asked.atOnce("renown_run_sessions")).toBe(2);
			// Each read of the settings also reads staff's rotation edits: one
			// for the party, one for the queue.
			expect(
				asked.finds("renown_playlist_overrides").length
			).toBeLessThanOrEqual(2);
		} finally {
			asked.stop();
		}
	});

	test("a mission back in rotation is open again, marked as cleared before", async () => {
		const [now, earlier, never] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		const run = (entry: PlaylistEntry, syncedAt: Date) => ({
			completed: true,
			map: entry.mapId,
			missionId: (entry.popfile ?? "").replace(/[^A-Za-z0-9_-]/g, "-"),
			mode: "rift",
			playlistId: "missions",
			runId: `${leader.steamId}-${entry.id}-${syncedAt.getTime()}`,
			stars: 3,
			steamId: leader.steamId,
			syncedAt,
		});
		// The Missions round is a week: 60 days ago is an earlier round.
		const longAgo = new Date(Date.now() - 60 * 86_400_000);
		database.seed("renown_run_sessions", [
			run(now, new Date()),
			run(now, longAgo),
			run(earlier, longAgo),
		]);
		signIn(leader);
		const shown = await status();
		expect(shown.me.cleared).toEqual([now.id]);
		// Cleared in an earlier round only: open again, with its mark.
		expect(shown.me.clearedBefore).toEqual([earlier.id]);
		expect(shown.me.clearedBefore).not.toContain(never.id);
	});
});
