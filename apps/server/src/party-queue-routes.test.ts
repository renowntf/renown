import { describe, expect, setSystemTime, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import {
	database,
	heartbeat,
	leader,
	MEMBER_AWAY_MS,
	missions,
	partyUp,
	post,
	readyUp,
	request,
	second,
	signIn,
	status,
	testEnv,
	third,
	usePartyRoutes,
} from "./party-routes-harness";

usePartyRoutes();

/** The leader and the second merc wait in line: the only server is full. */
async function queuedOnFullServer(at: number): Promise<void> {
	setSystemTime(new Date(at));
	database.seed("renown_server_heartbeats", [heartbeat({ players: 6 })]);
	await partyUp(second);
	expect((await post("/queue")).data.queue?.stage).toBe("searching");
}

/** It is `at` now, and the server reports that everyone left. */
function roomAt(at: number): void {
	setSystemTime(new Date(at));
	database.seed("renown_server_heartbeats", [heartbeat()]);
}

describe("The party queue", () => {
	test("a party gets slots on one server, and the leader can cancel", async () => {
		database.seed("renown_server_heartbeats", [
			heartbeat({ players: 5, serverId: "teufort-01" }),
			heartbeat({
				connectAddress: "203.0.113.6:27015",
				players: 3,
				serverId: "expeditions-01",
			}),
		]);
		await partyUp(second, third);
		const queued = await post("/queue");
		expect(queued.response.status).toBe(200);
		// The fuller server has one slot, so the party of three goes to the other.
		expect(queued.data.queue).toMatchObject({
			entryIds: [],
			match: {
				connectAddress: "203.0.113.6:27015",
				serverId: "expeditions-01",
			},
			position: 0,
			stage: "ready",
		});
		for (const merc of [second, third]) {
			signIn(merc);
			expect((await status()).queue?.match?.serverId).toBe("expeditions-01");
		}
		expect(
			database
				.documents("renown_queue_tickets")
				.map((ticket) => (ticket.match as { serverId: string }).serverId)
		).toEqual(["expeditions-01", "expeditions-01", "expeditions-01"]);

		signIn(leader);
		expect((await post("/queue/leave")).data.queue).toBeNull();
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
		signIn(third);
		expect((await status()).queue).toBeNull();
	});

	test("a party too big for the open slots waits in line", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 4 })]);
		await partyUp(second, third);
		const queued = await post("/queue");
		expect(queued.data.queue).toMatchObject({
			match: null,
			position: 1,
			stage: "searching",
		});
		expect(
			queued.data.lobby.playlists.find(
				(entry) => entry.playlistId === "missions"
			)
		).toMatchObject({ openSlots: 2, queued: 3 });
	});

	test("nobody joins a queued party, and the queue goes on when one leaves", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 4 })]);
		const code = await partyUp(second);
		await post("/queue");
		expect(database.documents("renown_queue_tickets")).toHaveLength(2);

		// Only the leader stops the queue for everyone (#142): a merc with the
		// link waits, and the party stays in line.
		signIn(third);
		const early = await post("/join", { code });
		expect(early.response.status).toBe(409);
		expect(early.error).toBe(
			"This party is in the queue right now. You can join once the leader stops the search or the match is over."
		);
		expect(database.documents("renown_queue_tickets")).toHaveLength(2);
		signIn(second);
		expect((await status()).party?.members).toHaveLength(2);

		signIn(leader);
		await post("/queue/leave");
		signIn(third);
		expect((await post("/join", { code })).response.status).toBe(200);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);

		// Their match was found before the leader stopped, so the second merc
		// readies up for this start too.
		await readyUp(second, third);
		await post("/queue");
		expect(database.documents("renown_queue_tickets")).toHaveLength(3);
		signIn(second);
		await post("/leave");
		expect(
			database.documents("renown_queue_tickets").map((ticket) => ticket._id)
		).toEqual([leader.steamId, third.steamId]);
	});

	test("Find a game again keeps the place in line and the match", async () => {
		const ticket = () => {
			const [mine] = database.documents("renown_queue_tickets");
			return mine as { joinedAt: Date; match: { serverId: string } | null };
		};
		const full = heartbeat({ players: 6 });
		database.seed("renown_server_heartbeats", [full]);
		signIn(leader);
		const start = Date.now();
		setSystemTime(new Date(start));
		expect((await post("/queue")).data.queue?.stage).toBe("searching");
		// The same merc on a second window that did not know yet.
		setSystemTime(new Date(start + 10_000));
		expect((await post("/queue")).response.status).toBe(200);
		expect(ticket().joinedAt.getTime()).toBe(start);

		// Two servers have room by now. The match found stays the same one.
		database.seed("renown_server_heartbeats", [
			heartbeat({ players: 3, serverId: "teufort-01" }),
			heartbeat({ players: 1, serverId: "expeditions-01" }),
		]);
		expect((await status()).queue?.match?.serverId).toBe("teufort-01");
		const { match } = ticket();
		setSystemTime(new Date(start + 20_000));
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		expect(ticket().match).toEqual(match);
		expect(ticket().joinedAt.getTime()).toBe(start);
	});

	test("the same missions picked again keep the party's place in line", async () => {
		const [first, other] = (await missions()) as [PlaylistEntry, PlaylistEntry];
		const start = Date.now();
		setSystemTime(new Date(start));
		database.seed("renown_server_heartbeats", [heartbeat({ players: 6 })]);
		await partyUp(second);
		await post("/selection", {
			entryIds: [first.id, other.id],
			pick: "chosen",
		});
		await post("/queue", { pings: { "eu-central": 30 } });
		const places = () =>
			database
				.documents("renown_queue_tickets")
				.map((ticket) => (ticket.joinedAt as Date).getTime());
		expect(places()).toEqual([start, start]);

		// Join now once more: the same pick in another order, with the default
		// for games in progress spelled out, then the start with newer pings.
		setSystemTime(new Date(start + 10_000));
		const again = await post("/selection", {
			entryIds: [other.id, first.id],
			joinInProgress: true,
			pick: "chosen",
		});
		expect(again.response.status).toBe(200);
		expect(again.data.queue?.stage).toBe("searching");
		expect(places()).toEqual([start, start]);
		const queued = await post("/queue", { pings: { "eu-central": 45 } });
		expect(queued.response.status).toBe(200);
		expect(places()).toEqual([start, start]);
		expect(
			database
				.documents("renown_queue_tickets")
				.find((ticket) => ticket._id === leader.steamId)?.pings
		).toEqual({ "eu-central": 45 });
	});

	test("another pick stops the search", async () => {
		const [first, other] = (await missions()) as [PlaylistEntry, PlaylistEntry];
		database.seed("renown_server_heartbeats", [heartbeat({ players: 6 })]);
		await partyUp(second);
		// Each one differs from the pick before it in one thing.
		for (const pick of [
			{ entryIds: [first.id], pick: "chosen" },
			{ entryIds: [other.id], pick: "chosen" },
			{ entryIds: [other.id], joinInProgress: false, pick: "chosen" },
			{ entryIds: [other.id], joinInProgress: false, pick: "uncompleted" },
		]) {
			expect((await post("/queue")).response.status).toBe(200);
			expect(database.documents("renown_queue_tickets")).toHaveLength(2);
			const changed = await post("/selection", pick);
			expect(changed.data.queue).toBeNull();
			expect(database.documents("renown_queue_tickets")).toHaveLength(0);
		}
	});

	test("a party waits for a member who went quiet, and nobody waits behind it", async () => {
		const start = Date.now();
		await queuedOnFullServer(start);
		signIn(third);
		expect((await post("/queue")).data.queue?.stage).toBe("searching");

		// Room for all three. The second merc's browser is quiet for 40 s.
		roomAt(start + 40_000);
		expect((await status()).queue?.stage).toBe("ready");
		signIn(leader);
		expect((await status()).queue).toMatchObject({
			match: null,
			stage: "searching",
		});

		// They are back, and the party plays together.
		roomAt(start + 45_000);
		for (const merc of [second, leader]) {
			signIn(merc);
			expect((await status()).queue).toMatchObject({
				match: { serverId: "teufort-01" },
				stage: "ready",
			});
		}
	});

	test("a party does not wait for a member who closed the page", async () => {
		const start = Date.now();
		await queuedOnFullServer(start);
		signIn(second);
		const closed = await request("/api/renown/party/closed", {
			body: "{}",
			headers: { "content-type": "application/json" },
			method: "POST",
		});
		expect(closed.status).toBe(200);
		expect(await closed.json()).toEqual({ ok: true });

		roomAt(start + 40_000);
		signIn(leader);
		expect((await status()).queue?.stage).toBe("ready");
		expect(
			database
				.documents("renown_queue_tickets")
				.filter((ticket) => ticket.match)
				.map((ticket) => ticket._id)
		).toEqual([leader.steamId]);
	});

	test("a page that was only reloaded keeps the member's place", async () => {
		const start = Date.now();
		await queuedOnFullServer(start);
		signIn(second);
		await post("/closed");
		setSystemTime(new Date(start + 5000));
		await status();

		roomAt(start + 40_000);
		signIn(leader);
		expect((await status()).queue).toMatchObject({
			match: null,
			stage: "searching",
		});
	});

	test("everyone has to be here to start, and nobody queues before the servers open", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 1 })]);
		await partyUp(second);
		setSystemTime(new Date(Date.now() + MEMBER_AWAY_MS + 1000));
		const away = await post("/queue");
		expect(away.response.status).toBe(409);
		expect(away.error).toContain("Example Merc 2 is away");

		setSystemTime();
		testEnv.RENOWN_PLAY = "closed";
		signIn(second);
		const closed = await status();
		expect(closed.open).toBe(false);
		expect(closed.party?.members).toHaveLength(2);
		signIn(leader);
		expect((await post("/queue")).response.status).toBe(403);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
		// An admin can still go in to test.
		signIn(leader, "admin");
		expect((await status()).open).toBe(true);
	});

	test("without a server to wait for the queue says so", async () => {
		signIn(leader);
		const none = await post("/queue");
		expect(none.response.status).toBe(409);
		expect(none.error).toBe(
			"No server can run this playlist right now. Pick another one or try again later."
		);
	});
});
