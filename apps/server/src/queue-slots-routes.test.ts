import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import {
	alchemyFleet,
	heartbeat,
	mercs,
	playlist,
	queue,
	resetQueue,
	seedServers,
	signIn,
} from "./queue-routes-harness";
import {
	database,
	downCollections,
	postJson,
	request,
	syncToken,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// The queue's held slots, requests from other sites and database outages.

useRenownRoutes();

describe("Queue and lobby", () => {
	beforeEach(resetQueue);

	test("refuses a request another site made the player's browser send", async () => {
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });

		// An image tag on another site: no Origin, but the browser says where
		// the request came from.
		const image = await request("/api/renown/queue", {
			headers: { "sec-fetch-site": "cross-site" },
		});
		expect(image.status).toBe(403);
		const script = await postJson(
			"/api/renown/queue/leave",
			{},
			{ origin: "https://other.example" }
		);
		expect(script.status).toBe(403);
		expect(database.documents("renown_queue_tickets")).toHaveLength(1);

		// The portal itself, from its own origin or from the same site.
		const portal = await postJson(
			"/api/renown/queue",
			{ playlistId: "missions" },
			{ origin: testEnv.CORS_ORIGIN, "sec-fetch-site": "cross-site" }
		);
		expect(portal.status).toBe(200);
		const sameSite = await request("/api/renown/queue", {
			headers: { "sec-fetch-site": "same-site" },
		});
		expect(sameSite.status).toBe(200);
		// A page served from the API's own host.
		const sameOrigin = await postJson(
			"/api/renown/queue",
			{ playlistId: "missions" },
			{ host: "api.renown.example", origin: "https://api.renown.example" }
		);
		expect(sameOrigin.status).toBe(200);
		const lookalike = await postJson(
			"/api/renown/queue",
			{ playlistId: "missions" },
			{ host: "api.renown.example", origin: "https://renown.example" }
		);
		expect(lookalike.status).toBe(403);
	});

	test("a held slot is let go soon after the game server says the player arrived", async () => {
		seedServers(heartbeat({ players: 5 }));
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		const seated = await queue("/api/renown/queue", { playlistId: "missions" });
		const heldUntil = Date.parse(seated.data.ticket?.match?.expiresAt ?? "");
		expect(heldUntil).toBe(start + 300_000);

		const config = (serverId: string) =>
			request(
				`/api/renown/player-config?serverId=${serverId}&steamId=${mercs[0].steamId}`,
				{ headers: { authorization: `Bearer ${syncToken}` } }
			);
		// Another server asking about the player changes nothing.
		await config("expeditions-01");
		expect(
			Date.parse((await queue()).data.ticket?.match?.expiresAt ?? "")
		).toBe(heldUntil);

		// The player has no spell loadout, so the answer is a 404. The slot
		// is let go all the same, 45 seconds later.
		expect((await config("teufort-01")).status).toBe(404);
		const arrived = await queue();
		expect(arrived.data.ticket?.stage).toBe("ready");
		expect(Date.parse(arrived.data.ticket?.match?.expiresAt ?? "")).toBe(
			start + 45_000
		);

		// The server counts the player itself by then. The ticket is done and
		// the next player gets the slot that opens.
		setSystemTime(new Date(start + 46_000));
		seedServers(heartbeat({ players: 5, syncedAt: new Date(start + 46_000) }));
		expect((await queue()).data.ticket).toBeNull();
		signIn(mercs[1]);
		const next = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(next.data.ticket?.stage).toBe("ready");
	});

	test("a slot nobody took goes to the next player after five minutes", async () => {
		seedServers(heartbeat({ players: 5 }));
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });
		signIn(mercs[1]);
		const waiting = await queue("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(waiting.data.ticket?.stage).toBe("searching");

		setSystemTime(new Date(start + 299_000));
		seedServers(heartbeat({ players: 5, syncedAt: new Date(start + 299_000) }));
		expect((await queue()).data.ticket?.stage).toBe("searching");

		setSystemTime(new Date(start + 301_000));
		expect((await queue()).data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
		signIn(mercs[0]);
		expect((await queue()).data.ticket).toBeNull();
	});

	test("nobody is seated on a server whose last report is old", async () => {
		seedServers(
			heartbeat({ players: 2, syncedAt: new Date(Date.now() - 100_000) })
		);
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(joined.data.ticket).toMatchObject({
			match: null,
			stage: "searching",
		});
		expect(playlist(joined.data, "missions")).toMatchObject({
			openSlots: 0,
			servers: 1,
		});

		// It reports again: the player is seated.
		seedServers(heartbeat({ players: 2 }));
		expect((await queue()).data.ticket?.stage).toBe("ready");
	});

	test("a started server reports in and takes the players who waited for it", async () => {
		testEnv.RENOWN_FLEET = "simulated";
		// Simulated servers outlive a test. Hours from now, any that an earlier
		// test or file started are long gone, so this one is the only server.
		const start = Date.now() + 6 * 3_600_000;
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", {
			playlistId: "expeditions",
		});
		expect(joined.data.ticket?.stage).toBe("starting");

		// The simulated server is up after 20 seconds and reports in. The
		// look after that seats the player on it.
		setSystemTime(new Date(start + 21_000));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		setSystemTime(new Date(start + 23_000));
		const seated = await queue();
		expect(seated.data.ticket).toMatchObject({
			match: { serverId: "simulated-expeditions" },
			position: 0,
			stage: "ready",
		});
		expect(playlist(seated.data, "expeditions")).toMatchObject({
			openSlots: 5,
			queued: 0,
			servers: 1,
		});
	});

	test("a clock set back forgets the simulated server it was starting", async () => {
		testEnv.RENOWN_FLEET = "simulated";
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "blitz" });
		const left = await queue("/api/renown/queue/leave");
		expect(playlist(left.data, "blitz")?.fleet).toBe("starting");

		// The host clock is stepped back an hour. The server was last asked
		// about "in the future": it is gone, not booting for another hour.
		setSystemTime(new Date(start - 3_600_000));
		const lobby = await queue();
		expect(playlist(lobby.data, "blitz")?.fleet).toBe("idle");
	});

	test("leaving needs a JSON request, so no other site can send it", async () => {
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		await queue("/api/renown/queue", { playlistId: "missions" });
		const form = await request("/api/renown/queue/leave", {
			body: "",
			headers: { "content-type": "text/plain" },
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_queue_tickets")).toHaveLength(1);
	});

	test("the Alchemy fleet stays off without a key", async () => {
		const alchemy = alchemyFleet();
		testEnv.ALCHEMY_API_KEY = undefined;
		signIn(mercs[0]);
		const joined = await postJson("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.status).toBe(409);
		expect(alchemy.calls).toEqual([]);
	});

	test("answers 503 while the database is down", async () => {
		seedServers(heartbeat());
		signIn(mercs[0]);
		downCollections.add("renown_queue_tickets");
		expect((await request("/api/renown/lobby")).status).toBe(503);
		expect((await request("/api/renown/queue")).status).toBe(503);
		expect(
			(await postJson("/api/renown/queue", { playlistId: "missions" })).status
		).toBe(503);
		expect((await postJson("/api/renown/queue/leave", {})).status).toBe(503);
	});
});
