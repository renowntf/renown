import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	mercs,
	request,
	resetPartyTest,
	restorePartyTest,
	send,
	signIn,
	testEnv,
} from "./party-test-harness";
import {
	act,
	advance,
	look,
	runEnds,
	seedUsers,
	setAutoQueue,
	ticketOf,
} from "./post-match-harness";

// After a run, auto-queue: the setting, the countdown a run end starts
// (through the game server's own end-screen call), Cancel, Queue again and
// the queue's rules. Example data only.

const [ada, bo, cy] = mercs as [
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
];

beforeEach(() => {
	resetPartyTest();
	seedUsers();
	// Queue penalties are off by default (#84); a test here meets a cooldown.
	database.seed("renown_game_config", [
		{ _id: "current", tunables: { party: { queuePenalties: true } } },
	]);
});
afterAll(restorePartyTest);

describe("The auto-queue setting", () => {
	test("is off by default and follows the Steam account", async () => {
		signIn(ada);
		const settings = await request("/api/renown/matchmaking-settings");
		expect(await settings.json()).toMatchObject({ autoQueue: false });
		expect((await look(ada)).autoQueue).toBe(false);
		await setAutoQueue(ada, true);
		expect((await look(ada)).autoQueue).toBe(true);
		signIn(ada);
		expect(
			await (await request("/api/renown/matchmaking-settings")).json()
		).toMatchObject({ autoQueue: true });
		// Another merc has their own.
		expect((await look(bo)).autoQueue).toBe(false);
	});

	test("a site older than the setting keeps it when it saves", async () => {
		await setAutoQueue(ada, true);
		advance(1000);
		signIn(ada);
		const saved = await send("/api/renown/matchmaking-settings", "PUT", {
			ignoreInvites: false,
			inviteMode: "freely",
			pingLimit: 120,
		});
		expect(saved.status).toBe(200);
		expect(await saved.json()).toMatchObject({
			autoQueue: true,
			pingLimit: 120,
		});
	});

	test("a guest, an account without Steam and another site are refused", async () => {
		expect((await request("/api/renown/post-match")).status).toBe(401);
		signIn({ id: "merc-email", name: "Example Email", steamId: "" });
		const noSteam = await request("/api/renown/post-match");
		expect(noSteam.status).toBe(409);
		expect(await noSteam.json()).toMatchObject({ code: "STEAM_REQUIRED" });
		signIn(ada);
		const foreign = await request("/api/renown/post-match", {
			headers: { origin: "https://example.com" },
		});
		expect(foreign.status).toBe(403);
		const notJson = await request("/api/renown/post-match/cancel", {
			method: "POST",
		});
		expect(notJson.status).toBe(415);
		expect((await act(ada, "auto-queue", { on: "yes" })).status).toBe(400);
	});
});

describe("Auto-queue after a run", () => {
	test("a run end starts a 10 second countdown, and the API queues at zero", async () => {
		await setAutoQueue(ada, true);
		await runEnds(ada, "run-1");
		const counting = await look(ada);
		expect(counting.run).toMatchObject({
			playlistId: "missions",
			runId: "run-1",
		});
		expect(counting.requeue).toMatchObject({
			canCancel: true,
			party: null,
			playlistId: "missions",
			state: "pending",
		});
		expect(Date.parse(counting.requeue?.dueAt ?? "") - Date.now()).toBe(10_000);
		expect(ticketOf(ada)).toBeNull();
		advance(9000);
		expect((await look(ada)).requeue?.state).toBe("pending");
		advance(1000);
		const queued = await look(ada);
		expect(queued.requeue?.state).toBe("queued");
		expect(queued.queued).toBe(true);
		expect(ticketOf(ada)).toMatchObject({ playlistId: "missions" });
		// The same run again (the end screen opened twice) starts nothing.
		await runEnds(ada, "run-1");
		expect((await look(ada)).requeue?.state).toBe("queued");
	});

	test("Cancel stops it, and nothing is queued", async () => {
		await setAutoQueue(ada, true);
		await runEnds(ada, "run-1");
		const cancelled = await act(ada, "cancel");
		expect(cancelled.status).toBe(200);
		expect(cancelled.data.requeue).toMatchObject({
			canCancel: false,
			message: "You cancelled the auto-queue",
			state: "cancelled",
		});
		// Queue again is offered instead.
		expect(cancelled.data.queueAgain).toEqual({
			available: true,
			playlistId: "missions",
			reason: null,
		});
		advance(15_000);
		expect((await look(ada)).queued).toBe(false);
		expect(ticketOf(ada)).toBeNull();
		expect((await act(ada, "cancel")).status).toBe(409);
	});

	test("turning the setting off stops it; turning it on after the run starts it", async () => {
		await setAutoQueue(ada, true);
		await runEnds(ada, "run-1");
		await setAutoQueue(ada, false);
		expect((await look(ada)).requeue).toMatchObject({
			message: "You turned auto-queue off",
			state: "cancelled",
		});
		await setAutoQueue(ada, true);
		expect((await look(ada)).requeue?.state).toBe("pending");
		advance(10_000);
		expect((await look(ada)).queued).toBe(true);
	});

	test("with the setting off: no countdown, one click Queue again", async () => {
		await runEnds(ada, "run-1");
		const state = await look(ada);
		expect(state.requeue).toBeNull();
		expect(state.queueAgain.available).toBe(true);
		const again = await act(ada, "queue-again");
		expect(again.status).toBe(200);
		expect(again.data.queued).toBe(true);
		expect(again.data.queueAgain).toMatchObject({
			available: false,
			reason: "You are in the queue",
		});
		expect(ticketOf(ada)).toMatchObject({ playlistId: "missions" });
		// Already queued: refused.
		expect((await act(ada, "queue-again")).status).toBe(409);
		// No run lately: nothing to queue again for.
		expect((await act(bo, "queue-again")).status).toBe(409);
	});

	test("the queue again for an Expedition run is the Expedition playlist", async () => {
		database.seed("renown_server_heartbeats", [
			{
				connectAddress: "203.0.113.6:27015",
				label: "Example Expeditions",
				map: "mvm_example",
				maxPlayers: 30,
				missionId: "",
				mode: "expedition",
				players: 0,
				playlistId: "expeditions",
				sequence: 1,
				serverId: "expeditions-01",
				status: "live",
				syncedAt: new Date(),
			},
		]);
		await runEnds(ada, "exp-1", "expeditions");
		const state = await look(ada);
		expect(state.run?.playlistId).toBe("expeditions");
		// Drop-in: no lobby to continue with.
		expect(state.rematch).toBeNull();
	});

	test("the servers closed: the countdown fails with the closed message", async () => {
		await setAutoQueue(ada, true);
		await runEnds(ada, "run-1");
		testEnv.RENOWN_PLAY = "closed";
		advance(10_000);
		const state = await look(ada);
		expect(state.requeue?.state).toBe("failed");
		expect(state.requeue?.message).toBe("Servers are closed right now");
		expect(state.serversOpen).toBe(false);
		expect(state.queueAgain.reason).toBe("Servers are closed right now");
		expect(ticketOf(ada)).toBeNull();
		const again = await act(ada, "queue-again");
		expect(again.status).toBe(403);
		expect(again.data.code).toBeDefined();
	});

	test("a queue cooldown refuses the countdown with the queue's own reason", async () => {
		await setAutoQueue(cy, true);
		database.seed("renown_leavers", [
			{
				_id: cy.steamId,
				leaves: [
					{ at: new Date(Date.now() - 60_000), key: "a", reason: "left" },
					{ at: new Date(Date.now() - 30_000), key: "b", reason: "left" },
				],
				steamId: cy.steamId,
			},
		]);
		await runEnds(cy, "run-1");
		advance(10_000);
		const state = await look(cy);
		expect(state.requeue?.state).toBe("failed");
		expect(state.requeue?.message).toBeTruthy();
		expect(ticketOf(cy)).toBeNull();
	});
});
