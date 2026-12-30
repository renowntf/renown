import { describe, expect, test } from "bun:test";
import { type PrivateServerView, parsePrivateServer } from "@renown/game-data";

import {
	ada,
	advance,
	database,
	heartbeat,
	request,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { addRow } from "./test-helpers/staff-session";

// A private server that nothing is heard of for some minutes, as after an
// API outage (hostClaim in private-server-store.ts). Example data only: every
// merc, server and address is made up.

useChatRoutes();

const ROUTE = "/api/renown/private-server";
const ADDRESS = "203.0.113.20:27015";
const MINUTE = 60_000;
const RUN = { players: 2, runInProgress: true, wave: 3, waves: 7 };

/** A report of the server a moment later: whether it is private. */
async function isPrivate(
	fields: Record<string, unknown> = {}
): Promise<boolean | undefined> {
	advance(1000);
	const response = await heartbeat(fields);
	expect(response.status).toBe(202);
	return ((await response.json()) as { private?: boolean }).private;
}

/** The host's own server, as /private reads it. */
async function ownServer(): Promise<PrivateServerView | null> {
	const response = await request(ROUTE);
	expect(response.status).toBe(200);
	const answer = parsePrivateServer(await response.json());
	if (!answer) {
		throw new Error("The private server answer has the wrong shape");
	}
	return answer.server;
}

/** Ada's private server, whose last report was this one. */
async function lastReported(fields: Record<string, unknown>): Promise<void> {
	const now = new Date();
	// A second server, so one may leave the pool.
	addRow("renown_server_heartbeats", {
		connectAddress: "203.0.113.21:27015",
		label: "Example Missions 02",
		map: "mvm_decoy",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players: 0,
		playlistId: "missions",
		sequence: 1,
		serverId: "zz-spare",
		status: "live",
		syncedAt: now,
	});
	addRow("renown_pass", {
		_id: ada.steamId,
		endsAt: new Date(now.getTime() + 30 * 86_400_000),
		log: [],
		name: ada.name,
		source: "staff",
		startedAt: now,
		updatedAt: now,
	});
	await isPrivate();
	signIn(ada);
	expect((await send("POST", `${ROUTE}/open`, {})).response.status).toBe(200);
	expect(await isPrivate()).toBe(true);
	expect(await isPrivate(fields)).toBe(true);
}

describe("Private servers: silent for some minutes", () => {
	test("with mercs on, it is still private when it reports again", async () => {
		await lastReported(RUN);
		advance(4 * MINUTE);
		// The host's page asks before the game server does.
		expect(await ownServer()).toMatchObject({
			closing: false,
			connectAddress: null,
			maxPlayers: 6,
			players: 2,
			ready: true,
		});
		expect(await isPrivate(RUN)).toBe(true);
		expect((await ownServer())?.connectAddress).toBe(ADDRESS);
	});

	test("so is one whose crew was loading the next map", async () => {
		await lastReported({
			crewHeld: [ada.steamId],
			crewHeldUntil: new Date(Date.now() + 2 * MINUTE).toISOString(),
		});
		advance(4 * MINUTE);
		expect(await ownServer()).not.toBeNull();
		expect(await isPrivate(RUN)).toBe(true);
	});

	test("after 10 minutes it is let go", async () => {
		await lastReported(RUN);
		advance(9 * MINUTE);
		expect(await ownServer()).not.toBeNull();
		advance(2 * MINUTE);
		expect(await ownServer()).toBeNull();
		expect(database.documents("renown_private_servers")).toHaveLength(0);
		expect(await isPrivate(RUN)).toBe(false);
	});

	test("the host closes it at once", async () => {
		await lastReported(RUN);
		advance(4 * MINUTE);
		const closed = await send("POST", `${ROUTE}/close`, {});
		expect(closed.response.status).toBe(200);
		expect(parsePrivateServer(closed.data)?.server).toBeNull();
		expect(await isPrivate(RUN)).toBe(false);
	});
});
