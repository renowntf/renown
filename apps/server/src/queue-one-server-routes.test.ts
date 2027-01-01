import { beforeEach, describe, expect, test } from "bun:test";

import {
	heartbeat,
	mercs,
	queue,
	resetQueue,
	seedServers,
	signIn,
} from "./queue-routes-harness";
import { database, useRenownRoutes } from "./renown-routes-harness";

// One empty server and two playlists that want it. The look of the first merc
// runs both playlists in one pass: Missions first, then Blitz.

useRenownRoutes();

const FIRST = mercs[0];
const SECOND = mercs[1];

/** Two mercs in line: one on both playlists, one who waits for Blitz only. */
function seedLine(): void {
	const now = Date.now();
	const line = (
		merc: (typeof mercs)[number],
		joinedAgo: number,
		playlistIds: string[]
	) => ({
		_id: merc.steamId,
		displayName: merc.name,
		expiresAt: new Date(now + 300_000),
		joinedAt: new Date(now - joinedAgo),
		playlistId: playlistIds[0],
		playlistIds,
		seenAt: new Date(now),
		userId: merc.id,
	});
	database.seed("renown_queue_tickets", [
		line(FIRST, 60_000, ["missions", "blitz"]),
		line(SECOND, 50_000, ["blitz"]),
	]);
}

function seatOf(merc: (typeof mercs)[number]) {
	const ticket = database
		.documents("renown_queue_tickets")
		.find((row) => row._id === merc.steamId) as
		| { match?: { serverId: string } | null }
		| undefined;
	return ticket?.match?.serverId ?? null;
}

describe("A merc banned from one server", () => {
	const ban = (servers: string[], expiresAt: Date | null = null) =>
		database.seed("renown_staff_bans", [
			{ _id: FIRST.steamId, expiresAt, servers, steamId: FIRST.steamId },
		]);
	const look = async () => {
		const now = Date.now();
		database.seed("renown_queue_tickets", [
			{
				_id: FIRST.steamId,
				displayName: FIRST.name,
				expiresAt: new Date(now + 300_000),
				joinedAt: new Date(now - 60_000),
				playlistId: "missions",
				seenAt: new Date(now),
				userId: FIRST.id,
			},
		]);
		signIn(FIRST);
		await queue();
		return seatOf(FIRST);
	};
	beforeEach(resetQueue);

	test("is seated on another one, also when that one is emptier", async () => {
		seedServers(
			heartbeat({ players: 5 }),
			heartbeat({ players: 1, serverId: "teufort-02" })
		);
		ban(["teufort-01"]);
		expect(await look()).toBe("teufort-02");
	});

	test("waits while only that one is open", async () => {
		seedServers(heartbeat());
		ban(["teufort-01"]);
		expect(await look()).toBeNull();
	});

	test("is seated there again once the ban is over", async () => {
		seedServers(heartbeat());
		ban(["teufort-01"], new Date(Date.now() - 1000));
		expect(await look()).toBe("teufort-01");
	});
});

describe("One empty server, two playlists", () => {
	beforeEach(resetQueue);

	test("a server a merc is seated on is not taken over by the next playlist", async () => {
		seedServers(heartbeat({ players: 0, playlistId: "missions" }));
		seedLine();
		signIn(FIRST);
		await queue();
		expect(seatOf(FIRST)).toBe("teufort-01");
		expect(seatOf(SECOND)).toBeNull();
		expect(database.documents("renown_server_orders")).toHaveLength(0);
	});

	test("a server that was just taken over seats nobody of its old playlist", async () => {
		seedServers(heartbeat({ players: 0, playlistId: "blitz" }));
		seedLine();
		signIn(FIRST);
		await queue();
		expect(seatOf(FIRST)).toBe("teufort-01");
		expect(seatOf(SECOND)).toBeNull();
		expect(database.documents("renown_server_orders")).toMatchObject([
			{ _id: "teufort-01", playlistId: "missions" },
		]);
	});
});
