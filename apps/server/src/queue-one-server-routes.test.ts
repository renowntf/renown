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
