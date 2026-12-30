import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	heartbeat,
	mercs,
	partyUp,
	post,
	resetPartyTest,
	restorePartyTest,
	signIn,
	status,
} from "./party-test-harness";
import {
	act,
	advance,
	look,
	onGameServer,
	runEnds,
	seedUsers,
	setAutoQueue,
	ticketOf,
} from "./post-match-harness";
import { GROUP_GATHER_MS } from "./post-match-lobby";

// After a run, "Continue with this lobby" and parties: the lobby group of a
// run (ready x/y, the timer, all ready, some ready, a leaver), the party
// leader's auto-queue for the party, and the tickets kept alive for mercs
// still in TF2. Example data only.

const [ada, bo, cy, dee] = mercs as [
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
];

beforeEach(() => {
	resetPartyTest();
	seedUsers();
});
afterAll(restorePartyTest);

/** The run ends for these mercs, one after another. */
async function runEndsFor(runId: string, ...players: (typeof mercs)[number][]) {
	for (const merc of players) {
		await runEnds(merc, runId);
	}
}

/** When the merc's ticket was last looked at; the ticket must stand. */
function seenOf(merc: (typeof mercs)[number]): Date {
	const seen = ticketOf(merc)?.seenAt;
	if (!(seen instanceof Date)) {
		throw new Error(`${merc.name} holds no ticket`);
	}
	return seen;
}

/** The party each merc is in now, by its id. */
async function partyIdOf(merc: (typeof mercs)[number]): Promise<string | null> {
	signIn(merc);
	return (await status()).party?.id ?? null;
}

describe("Continue with this lobby", () => {
	test("everyone who played sees ready x/y, who is ready and the timer", async () => {
		await runEndsFor("run-1", ada, bo, cy);
		const before = await look(ada);
		expect(before.rematch).toMatchObject({
			outcome: null,
			playlistId: "missions",
			ready: 0,
			state: "open",
			total: 3,
		});
		expect(Date.parse(before.rematch?.endsAt ?? "") - Date.now()).toBe(60_000);
		const readied = await act(bo, "ready");
		expect(readied.status).toBe(200);
		expect(readied.data.rematch).toMatchObject({ ready: 1, total: 3 });
		const seen = await look(cy);
		expect(seen.rematch?.members.map((member) => member.ready)).toEqual([
			false,
			true,
			false,
		]);
		expect(seen.rematch?.members.find((member) => member.you)?.steamId).toBe(
			cy.steamId
		);
	});

	test("all ready: one party, queued together at once", async () => {
		await runEndsFor("run-1", ada, bo, cy);
		await act(cy, "ready");
		advance(100);
		await act(ada, "ready");
		// The group gathers first: more of the run's mercs may still come.
		advance(GROUP_GATHER_MS);
		const last = await act(bo, "ready");
		expect(last.data.rematch?.state).toBe("formed");
		expect(last.data.queued).toBe(true);
		const partyId = await partyIdOf(ada);
		expect(partyId).not.toBeNull();
		expect(await partyIdOf(bo)).toBe(partyId);
		expect(await partyIdOf(cy)).toBe(partyId);
		for (const merc of [ada, bo, cy]) {
			expect(ticketOf(merc)).toMatchObject({ partyId, playlistId: "missions" });
		}
		// Nobody readied first as an old leader: the first to ready leads.
		expect((await look(ada)).rematch?.outcome).toBe("Lobby queued, 3 mercs");
		expect((await look(cy)).rematch?.outcome).toBe("Lobby queued, 3 mercs");
	});

	test("the old party leader leads the new party when ready", async () => {
		await partyUp(bo, ada);
		await runEndsFor("run-1", ada, bo, cy);
		expect(
			(await look(ada)).rematch?.members.find((member) => member.leader)
				?.steamId
		).toBe(bo.steamId);
		await act(cy, "ready");
		advance(100);
		await act(ada, "ready");
		advance(GROUP_GATHER_MS);
		await act(bo, "ready");
		signIn(cy);
		const party = (await status()).party;
		expect(party?.members.find((member) => member.leader)?.steamId).toBe(
			bo.steamId
		);
		expect(party?.members).toHaveLength(3);
	});

	test("timer runs out with some ready: they go together, the others fall back", async () => {
		await setAutoQueue(dee, true);
		await runEndsFor("run-1", ada, bo, cy, dee);
		await act(ada, "ready");
		await act(bo, "ready");
		// Dee's own countdown runs out first: alone, as before.
		advance(10_000);
		expect((await look(dee)).queued).toBe(true);
		advance(50_000);
		const ended = await look(ada);
		expect(ended.rematch?.state).toBe("formed");
		expect(ended.queued).toBe(true);
		expect(await partyIdOf(ada)).toBe(await partyIdOf(bo));
		const left = await look(cy);
		expect(left.rematch?.outcome).toBe("The lobby went on without you");
		expect(left.queued).toBe(false);
		// Dee kept the ticket of their own countdown.
		expect(ticketOf(dee)?.partyId ?? null).toBeNull();
		expect((await act(ada, "ready")).status).toBe(409);
	});

	test("one ready at the end of the timer is queued alone", async () => {
		await runEndsFor("run-1", ada, bo);
		await act(ada, "ready");
		advance(60_000);
		const state = await look(ada);
		expect(state.rematch?.outcome).toBe("You are queued on your own");
		expect(ticketOf(ada)).toMatchObject({ partyId: null });
		expect(ticketOf(bo)).toBeNull();
	});

	test("ready holds the countdown; leaving starts it again", async () => {
		await setAutoQueue(ada, true);
		await runEndsFor("run-1", ada, bo, cy);
		const readied = await act(ada, "ready");
		expect(readied.data.requeue).toMatchObject({
			message: "You readied up with the lobby",
			state: "cancelled",
		});
		advance(10_000);
		expect((await look(ada)).queued).toBe(false);
		const left = await act(ada, "leave");
		expect(left.status).toBe(200);
		expect(left.data.requeue?.state).toBe("pending");
		expect(left.data.rematch).toMatchObject({ ready: 0, total: 2 });
		expect(left.data.rematch?.members[0]?.left).toBe(true);
		advance(10_000);
		expect((await look(ada)).queued).toBe(true);
		// A leaver cannot ready or leave again.
		expect((await act(ada, "ready")).status).toBe(409);
		expect((await act(ada, "leave")).status).toBe(409);
		// Someone who played no run has no lobby.
		expect((await act(dee, "ready")).status).toBe(404);
	});

	test("the first to ready waits for the squad, then the sweep forms the group (#221)", async () => {
		await runEndsFor("run-1", ada);
		expect((await act(ada, "ready")).status).toBe(200);
		advance(3000);
		await runEndsFor("run-1", bo, cy);
		await act(bo, "ready");
		await act(cy, "ready");
		expect((await look(ada)).rematch?.state).toBe("open");
		advance(GROUP_GATHER_MS);
		const formed = await look(ada);
		expect(formed.rematch?.state).toBe("formed");
		expect(formed.rematch?.outcome).toBe("Lobby queued, 3 mercs");
		expect(await partyIdOf(cy)).toBe(await partyIdOf(ada));
	});

	test("the last ready merc after a leaver closes the group at once", async () => {
		await runEndsFor("run-1", ada, bo, cy);
		await act(ada, "ready");
		await act(bo, "ready");
		advance(GROUP_GATHER_MS);
		const left = await act(cy, "leave");
		expect(left.data.rematch?.state).toBe("formed");
		expect(left.data.rematch?.outcome).toBe("You left the lobby");
		expect(await partyIdOf(ada)).toBe(await partyIdOf(bo));
	});

	test("a merc who joined a friend's party after readying stays in it (#926)", async () => {
		await runEndsFor("run-1", ada, bo, cy);
		await act(ada, "ready");
		await act(bo, "ready");
		await act(cy, "ready");
		advance(100);
		// Dee played no part in the run.
		const code = await partyUp(dee);
		signIn(ada);
		expect((await post("/join", { code })).response.status).toBe(200);
		advance(60_000);
		const { rematch } = await look(ada);
		expect(rematch?.outcome).toBe("You are in another party now");
		expect(rematch?.members.map((member) => member.ready)).toEqual([
			false,
			true,
			true,
		]);
		expect(await partyIdOf(ada)).not.toBeNull();
		expect(await partyIdOf(ada)).toBe(await partyIdOf(dee));
		expect(ticketOf(ada)).toBeNull();
		// The others go on together without her.
		expect((await look(bo)).rematch?.outcome).toBe("Lobby queued, 2 mercs");
		expect(await partyIdOf(cy)).toBe(await partyIdOf(bo));
	});

	test("a party of the run's own mercs, made after readying, goes on as one", async () => {
		await runEndsFor("run-1", ada, bo, cy);
		await act(ada, "ready");
		await act(bo, "ready");
		await act(cy, "ready");
		advance(100);
		const code = await partyUp(bo);
		signIn(ada);
		expect((await post("/join", { code })).response.status).toBe(200);
		advance(60_000);
		expect((await look(ada)).rematch?.outcome).toBe("Lobby queued, 3 mercs");
		expect(await partyIdOf(ada)).toBe(await partyIdOf(cy));
		expect(await partyIdOf(bo)).toBe(await partyIdOf(cy));
	});
});

describe("A party after a run", () => {
	test("only the leader's setting counts; members see the party's countdown", async () => {
		await partyUp(ada, bo);
		await setAutoQueue(bo, true);
		await runEndsFor("run-1", ada, bo);
		// The member's own setting starts nothing for the party.
		expect((await look(bo)).requeue).toBeNull();
		advance(10_000);
		expect(ticketOf(ada)).toBeNull();

		await setAutoQueue(ada, true);
		await runEndsFor("run-2", ada, bo);
		const member = await look(bo);
		expect(member.requeue).toMatchObject({
			canCancel: false,
			party: { leaderName: "Example Merc 1", size: 2, youLead: false },
			state: "pending",
		});
		expect(member.queueAgain.reason).toBe("The countdown queues you");
		// A member cannot cancel the party's countdown; they can leave the party.
		expect((await act(bo, "cancel")).status).toBe(403);
		advance(10_000);
		// The sweep (every second in the API; on a look here) queues the party.
		expect((await look(ada)).requeue?.state).toBe("queued");
		const partyId = await partyIdOf(ada);
		expect(ticketOf(ada)).toMatchObject({ partyId });
		expect(ticketOf(bo)).toMatchObject({ partyId });
		expect((await look(bo)).requeue?.state).toBe("queued");
	});

	test("a member who leaves the party during the countdown stays out", async () => {
		await partyUp(ada, bo);
		await setAutoQueue(ada, true);
		await runEndsFor("run-1", ada, bo);
		signIn(bo);
		expect((await post("/leave")).response.status).toBe(200);
		advance(10_000);
		expect((await look(ada)).queued).toBe(true);
		expect(ticketOf(ada)).toMatchObject({ partyId: null });
		expect(ticketOf(bo)).toBeNull();
	});

	test("Queue again is the leader's; a member is told who queues", async () => {
		await partyUp(ada, bo);
		await runEndsFor("run-1", ada, bo);
		const member = await look(bo);
		expect(member.queueAgain).toMatchObject({
			available: false,
			reason: "Example Merc 1 leads the party and queues it",
		});
		expect((await act(bo, "queue-again")).status).toBe(409);
		expect((await act(ada, "queue-again")).data.queued).toBe(true);
		expect(ticketOf(bo)).not.toBeNull();
	});

	test("ready in the open lobby: no Queue again until the lobby ends", async () => {
		await runEndsFor("run-1", ada, bo, cy);
		const ready = await act(ada, "ready");
		expect(ready.data.queueAgain).toMatchObject({
			available: false,
			reason: "You readied up with the lobby",
		});
		const refused = await act(ada, "queue-again");
		expect(refused.status).toBe(409);
		expect(refused.data.error).toBe("You readied up with the lobby");
		expect(ticketOf(ada)).toBeNull();
		// Leaving the lobby gives it back.
		expect((await act(ada, "leave")).data.queueAgain.available).toBe(true);
	});

	test("a member still in TF2 counts as here; one gone from both is away", async () => {
		await partyUp(ada, bo);
		await setAutoQueue(ada, true);
		await runEndsFor("run-1", ada, bo);
		// Bo's site has not asked for a minute and a half: away for the party.
		advance(90_000);
		await setAutoQueue(ada, false);
		await setAutoQueue(ada, true);
		advance(10_000);
		const refused = await look(ada);
		expect(refused.requeue?.state).toBe("failed");
		expect(refused.requeue?.message).toContain("is away");
		// A game server synced Bo just now: he is in TF2, so here.
		onGameServer(bo);
		const again = await act(ada, "queue-again");
		expect(again.status).toBe(200);
		expect(ticketOf(bo)).not.toBeNull();
	});
});

describe("Staying together comes first", () => {
	test("a merc still on the run's server keeps no countdown until they leave it", async () => {
		await setAutoQueue(ada, true);
		onGameServer(ada);
		await runEnds(ada, "run-1");
		advance(10_000);
		const held = await look(ada);
		expect(held.requeue).toMatchObject({
			message: "Stayed on the server with the crew",
			state: "cancelled",
		});
		expect(ticketOf(ada)).toBeNull();
		// Ada leaves: the server holds her crew slot and says so.
		database.seed("renown_server_heartbeats", [
			heartbeat({
				crewHeld: [ada.steamId],
				crewHeldUntil: new Date(Date.now() + 300_000),
			}),
		]);
		advance(6000);
		expect((await look(ada)).requeue?.state).toBe("pending");
		advance(10_000);
		expect((await look(ada)).queued).toBe(true);
		expect(ticketOf(ada)).not.toBeNull();
	});

	test("in the lobby, nobody waits for a merc on the run's server who did not ready", async () => {
		onGameServer(ada);
		await runEndsFor("run-1", ada, bo, cy);
		const open = await look(bo);
		const plate = open.rematch?.members.find(
			(member) => member.steamId === ada.steamId
		);
		expect(plate).toMatchObject({ left: false, ready: false, stayed: true });
		expect(open.rematch?.ready).toBe(0);
		await act(bo, "ready");
		advance(GROUP_GATHER_MS);
		const last = await act(cy, "ready");
		expect(last.data.rematch?.state).toBe("formed");
		const partyId = await partyIdOf(bo);
		expect(partyId).not.toBeNull();
		expect(await partyIdOf(cy)).toBe(partyId);
		expect(await partyIdOf(ada)).toBeNull();
		expect(ticketOf(ada)).toBeNull();
		expect((await look(ada)).rematch?.outcome).toBe(
			"Stayed on the server with the crew"
		);
		expect((await look(bo)).rematch?.outcome).toBe("Lobby queued, 2 mercs");
	});
});

describe("Tickets kept alive after a run", () => {
	test("while the merc is in TF2 the API keeps the ticket; once gone, it lapses", async () => {
		// No server has room: the ticket waits.
		database.seed("renown_server_heartbeats", [
			{
				connectAddress: "203.0.113.5:27015",
				label: "Example Missions",
				map: "mvm_example",
				maxPlayers: 6,
				missionId: "",
				mode: "rift",
				players: 6,
				playlistId: "missions",
				sequence: 1,
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date(),
			},
		]);
		await setAutoQueue(ada, true);
		await runEnds(ada, "run-1");
		advance(10_000);
		expect((await look(ada)).queued).toBe(true);
		const queuedAt = seenOf(ada).getTime();
		// The site sleeps in a background tab; a game server still syncs Ada.
		advance(40_000);
		onGameServer(ada);
		await act(bo, "cancel");
		const kept = seenOf(ada).getTime();
		expect(kept).toBeGreaterThan(queuedAt);
		expect(Date.now() - kept).toBeLessThan(30_000);
		// Three minutes later no server has synced her and no site asked.
		advance(180_000);
		await act(bo, "cancel");
		expect(Date.now() - seenOf(ada).getTime()).toBeGreaterThan(30_000);
	});
});
