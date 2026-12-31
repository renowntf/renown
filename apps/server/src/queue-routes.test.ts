import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import {
	alchemyFleet,
	heartbeat,
	mercs,
	playlist,
	queue,
	type QueueAnswer,
	resetQueue,
	seedServers,
	signIn,
} from "./queue-routes-harness";
import {
	collectionReads,
	database,
	postJson,
	queueTuning,
	request,
	setSession,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";
import { type FakeMongoDocument } from "./test-helpers/fake-mongo";

// The queue and the lobby: tickets, the simulated fleet and rationing.

useRenownRoutes();

describe("Queue and lobby", () => {
	beforeEach(resetQueue);

	test("the lobby is public and counts servers, open slots and the queue", async () => {
		seedServers(heartbeat({ players: 4 }));
		const response = await request("/api/renown/lobby");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const lobby = (await response.json()) as QueueAnswer["lobby"];
		expect(
			lobby.playlists.find((entry) => entry.playlistId === "missions")
		).toEqual({
			etaSeconds: null,
			fleet: "off",
			openSlots: 2,
			playlistId: "missions",
			pool: 1,
			queued: 0,
			servers: 1,
		});
		expect(lobby.playlists.length).toBeGreaterThan(1);
	});

	test("the queue needs a signed-in Steam account", async () => {
		seedServers(heartbeat());
		for (const path of ["/api/renown/queue", "/api/renown/queue/leave"]) {
			const guest = await postJson(path, { playlistId: "missions" });
			expect(guest.status).toBe(401);
			expect(guest.headers.get("cache-control")).toContain("no-store");
		}
		expect((await request("/api/renown/queue")).status).toBe(401);

		setSession({ user: { id: "email-only", name: "Example Email Merc" } });
		const noSteam = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(noSteam.status).toBe(409);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
	});

	test("refuses an unknown playlist and a playlist nobody can serve", async () => {
		signIn(mercs[0]);
		const unknown = await postJson("/api/renown/queue", { playlistId: "nope" });
		expect(unknown.status).toBe(400);
		const empty = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(empty.status).toBe(409);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
	});

	test("holds the open slot for the first player and queues the second", async () => {
		seedServers(heartbeat({ players: 5 }));

		signIn(mercs[0]);
		const first = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(first.response.status).toBe(200);
		expect(first.response.headers.get("cache-control")).toContain("no-store");
		expect(first.data.ticket).toMatchObject({
			match: { connectAddress: "203.0.113.5:27015", serverId: "teufort-01" },
			playlistId: "missions",
			position: 0,
			stage: "ready",
		});
		expect(playlist(first.data, "missions")).toMatchObject({
			openSlots: 0,
			queued: 0,
		});

		signIn(mercs[1]);
		const second = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(second.data.ticket).toMatchObject({
			match: null,
			mercs: ["Example Merc 2"],
			position: 1,
			stage: "searching",
		});
		expect(playlist(second.data, "missions")?.queued).toBe(1);

		// The slot stays with the first player on every later look.
		signIn(mercs[0]);
		expect((await queue()).data.ticket?.stage).toBe("ready");
		signIn(mercs[1]);
		expect((await queue()).data.ticket?.stage).toBe("searching");

		// When the first player gives the slot up, the next in line gets it.
		signIn(mercs[0]);
		const left = await queue("/api/renown/queue/leave");
		expect(left.response.status).toBe(200);
		expect(left.data.ticket).toBeNull();
		signIn(mercs[1]);
		expect((await queue()).data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("a player holds one ticket, and moving it starts at the back", async () => {
		seedServers(
			heartbeat({ players: 6 }),
			heartbeat({
				connectAddress: "203.0.113.6:27015",
				label: "Example Expeditions",
				mode: "expedition",
				players: 6,
				playlistId: "expeditions",
				serverId: "expeditions-01",
			})
		);
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });
		const again = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(again.data.ticket?.position).toBe(1);
		const [kept] = database.documents("renown_queue_tickets");

		const moved = await queue("/api/renown/queue", {
			playlistId: "expeditions",
		});
		expect(moved.data.ticket).toMatchObject({
			playlistId: "expeditions",
			position: 1,
		});
		expect(playlist(moved.data, "missions")?.queued).toBe(0);
		const tickets = database.documents("renown_queue_tickets");
		expect(tickets).toHaveLength(1);
		const joinedAt = (ticket: FakeMongoDocument | undefined) =>
			ticket?.joinedAt instanceof Date ? ticket.joinedAt.getTime() : Number.NaN;
		expect(joinedAt(tickets[0])).toBeGreaterThanOrEqual(joinedAt(kept));
	});

	test("the simulated fleet starts a server for a player who queues", async () => {
		testEnv.RENOWN_FLEET = "simulated";
		const before = (await (
			await request("/api/renown/lobby")
		).json()) as QueueAnswer["lobby"];
		expect(
			before.playlists.find((entry) => entry.playlistId === "blitz")?.fleet
		).toBe("idle");

		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket).toMatchObject({
			match: null,
			position: 1,
			stage: "starting",
		});
		expect(joined.data.ticket?.etaSeconds).toBeGreaterThan(0);
		expect(joined.data.ticket?.etaSeconds).toBeLessThanOrEqual(20);
		expect(playlist(joined.data, "blitz")?.fleet).toBe("starting");
	});

	test("a held slot is not counted twice once its player is on the server", async () => {
		seedServers(heartbeat({ players: 4 }));
		signIn(mercs[0]);
		const first = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(first.data.ticket?.stage).toBe("ready");
		expect(playlist(first.data, "missions")?.openSlots).toBe(1);

		// The first player joined: the server reports one more. The slot is
		// still held for two minutes, but it is the same slot.
		seedServers(heartbeat({ players: 5 }));
		expect(playlist((await queue()).data, "missions")?.openSlots).toBe(1);
		signIn(mercs[1]);
		const second = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(second.data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("a player who asks in a flood gets the last answer again", async () => {
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });

		queueTuning.statusMs = 60_000;
		expect((await queue()).data.ticket?.stage).toBe("searching");
		const reads = collectionReads.get("renown_queue_tickets") ?? 0;
		seedServers(heartbeat({ players: 5 }));
		for (let look = 0; look < 5; look += 1) {
			expect((await queue()).data.ticket?.stage).toBe("searching");
		}
		expect(collectionReads.get("renown_queue_tickets") ?? 0).toBe(reads);

		// Leaving and joining always get a fresh answer.
		const left = await queue("/api/renown/queue/leave");
		expect(left.data.ticket).toBeNull();
		const back = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(back.data.ticket?.stage).toBe("ready");
	});

	test("the public lobby is worked out once for many visitors", async () => {
		seedServers(heartbeat({ players: 4 }));
		const openSlots = async () =>
			playlist(
				{
					lobby: (await (
						await request("/api/renown/lobby")
					).json()) as QueueAnswer["lobby"],
					ticket: null,
				},
				"missions"
			)?.openSlots;
		// The first look is worked out afresh, then kept.
		expect(await openSlots()).toBe(2);
		queueTuning.lobbyMs = 60_000;
		seedServers(heartbeat({ players: 6 }));
		expect(await openSlots()).toBe(2);
		queueTuning.lobbyMs = 0;
		expect(await openSlots()).toBe(0);
	});

	test("mercs who wait for nothing share one look, until the queue changes", async () => {
		seedServers(heartbeat({ players: 3 }));
		const openSlots = async (merc: (typeof mercs)[number]) => {
			signIn(merc);
			return playlist((await queue()).data, "missions")?.openSlots;
		};
		expect(await openSlots(mercs[0])).toBe(3);
		queueTuning.lobbyMs = 60_000;
		seedServers(heartbeat({ players: 5 }));
		expect(await openSlots(mercs[1])).toBe(3);
		// A merc joins and leaves again: nobody gets the look from before.
		signIn(mercs[2]);
		await queue("/api/renown/queue", { playlistId: "missions" });
		await queue("/api/renown/queue/leave");
		expect(await openSlots(mercs[1])).toBe(1);
	});

	test("a server is started only for a player who waited a moment", async () => {
		const alchemy = alchemyFleet();
		queueTuning.wakeAfterMs = 8000;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.data.ticket?.stage).toBe("searching");
		setSystemTime(new Date(start + 4000));
		expect((await queue()).data.ticket?.stage).toBe("searching");
		expect(alchemy.wakes()).toEqual([]);

		// A misclick that is taken back starts nothing.
		await queue("/api/renown/queue/leave");
		setSystemTime(new Date(start + 20_000));
		expect(alchemy.wakes()).toEqual([]);

		await queue("/api/renown/queue", { playlistId: "blitz" });
		setSystemTime(new Date(start + 28_500));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("one player gets two server starts an hour", async () => {
		const alchemy = alchemyFleet({
			pools: "blitz=pool-b;missions=pool-m;expeditions=pool-e",
		});
		queueTuning.playerWakesPerHour = 2;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[2]);
		for (const playlistId of ["blitz", "missions"]) {
			const moved = await queue("/api/renown/queue", { playlistId });
			expect(moved.data.ticket?.stage).toBe("starting");
		}
		expect(alchemy.wakes()).toHaveLength(2);

		// The third playlist has a sleeping server too, but this player has
		// no start left. Another player still gets one.
		const third = await queue("/api/renown/queue", {
			playlistId: "expeditions",
		});
		expect(third.data.ticket?.stage).toBe("searching");
		expect(playlist(third.data, "expeditions")?.fleet).toBe("idle");
		expect(alchemy.wakes()).toHaveLength(2);

		// An hour later the player has starts again.
		setSystemTime(new Date(start + 3_601_000));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		expect(alchemy.wakes()).toHaveLength(3);
	});

	test("no server is started beyond the daily limit for all players", async () => {
		const alchemy = alchemyFleet();
		testEnv.RENOWN_FLEET_DAILY_WAKES = 0;
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.data.ticket?.stage).toBe("searching");
		expect((await queue()).data.ticket?.stage).toBe("searching");
		expect(alchemy.wakes()).toEqual([]);
	});

	test("a player who joins and leaves in a flood is refused for a moment", async () => {
		seedServers(heartbeat({ players: 6 }));
		queueTuning.changesPerWindow = 6;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[3]);
		for (let change = 0; change < 3; change += 1) {
			const joined = await postJson("/api/renown/queue", {
				playlistId: "missions",
			});
			expect(joined.status).toBe(200);
			expect((await postJson("/api/renown/queue/leave", {})).status).toBe(200);
		}
		const refused = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(refused.status).toBe(429);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
		// Looking at the queue is not a change.
		expect((await request("/api/renown/queue")).status).toBe(200);

		setSystemTime(new Date(start + 10_500));
		const later = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(later.status).toBe(200);
	});
});
