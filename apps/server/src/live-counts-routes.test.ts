import { describe, expect, test } from "bun:test";
import {
	LIVE_COUNTS_EVENT,
	type LiveCounts,
	parseLiveCounts,
} from "@renown/game-data";

import {
	ada,
	advance,
	ben,
	database,
	downCollections,
	heartbeat,
	openStream,
	postJson,
	request,
	START,
	signIn,
	type TestStream,
	useChatRoutes,
} from "./chat-routes-harness";

// The live counts: how many queue, play and have the chat open, from the
// real write paths (a queue ticket, a server heartbeat, an open chat
// stream). Example data only.

const { ONLINE_WINDOW_MS } = await import("./activity-store");
const { TICKET_TTL_MS } = await import("./services/queue-model");

useChatRoutes();

async function counts(): Promise<LiveCounts> {
	const response = await request("/api/renown/live-counts");
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("no-store");
	const parsed = parseLiveCounts(await response.json());
	if (!parsed) {
		throw new Error("The live counts answer has the wrong shape");
	}
	return parsed;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The next pushed counts on a stream. */
async function pushed(stream: TestStream): Promise<LiveCounts> {
	const event = await stream.nextOf(LIVE_COUNTS_EVENT);
	expect(event.topic).toBe("live-counts");
	const parsed = parseLiveCounts(event.data);
	if (!parsed) {
		throw new Error("The pushed live counts have the wrong shape");
	}
	return parsed;
}

describe("Live counts", () => {
	test("nobody queues, plays or chats on a quiet site", async () => {
		expect(await counts()).toMatchObject({
			inChat: 0,
			playing: 0,
			queued: 0,
			servers: [],
		});
	});

	test("playing follows each server heartbeat, and a silent server drops out", async () => {
		expect((await heartbeat({ players: 4 })).status).toBe(202);
		expect(await counts()).toMatchObject({
			playing: 4,
			servers: [
				{
					label: "Example Missions 01",
					map: "mvm_decoy",
					maxPlayers: 6,
					players: 4,
					playlistId: "missions",
					serverId: "teufort-01",
				},
			],
		});
		advance(30_000);
		await heartbeat({ players: 6, sequence: 2 });
		expect((await counts()).playing).toBe(6);
		// No heartbeat for longer than the online window: it is not live.
		advance(ONLINE_WINDOW_MS + 1);
		expect(await counts()).toMatchObject({ playing: 0, servers: [] });
	});

	test("a server the pool moves to Attack on Teufort counts as AOT, then Missions again", async () => {
		await heartbeat({ players: 2 });
		expect((await counts()).servers[0]?.playlistId).toBe("missions");
		// Empty, the pool moves it to AOT: its next heartbeat says so.
		advance(30_000);
		await heartbeat({
			map: "ctf_2fort",
			mode: "aot",
			playlistId: undefined,
			players: 3,
			sequence: 2,
			serverType: "aot",
			slots: 64,
		});
		const onAot = await counts();
		expect(onAot.playing).toBe(3);
		expect(onAot.servers.map((server) => server.playlistId)).toEqual(["aot"]);
		// Back on Missions when the pool moves it again.
		advance(30_000);
		await heartbeat({ players: 0, sequence: 3 });
		expect((await counts()).servers[0]?.playlistId).toBe("missions");
	});

	test("the counts carry a server's name and numbers, never its address", async () => {
		await heartbeat({ connectAddress: "203.0.113.20:27015", players: 2 });
		const raw = await (await request("/api/renown/live-counts")).text();
		expect(raw).not.toContain("203.0.113.20");
		expect(raw).not.toContain("27015");
	});

	test("queuing follows the queue: a merc who joins is counted once, and not after leaving", async () => {
		// The one server is full, so whoever joins waits.
		await heartbeat({ players: 6 });
		signIn(ada);
		expect(
			(await postJson("/api/renown/queue", { playlistId: "missions" })).status
		).toBe(200);
		expect((await counts()).queued).toBe(1);
		// Asking again is the same ticket.
		await postJson("/api/renown/queue", { playlistId: "missions" });
		expect((await counts()).queued).toBe(1);
		signIn(ben);
		await postJson("/api/renown/queue", { playlistId: "missions" });
		const two = await counts();
		expect(two.queued).toBe(2);
		expect(
			two.playlists.find((entry) => entry.playlistId === "missions")?.queued
		).toBe(2);
		await postJson("/api/renown/queue/leave", {});
		expect((await counts()).queued).toBe(1);
		// A ticket nobody refreshes runs out.
		advance(TICKET_TTL_MS + 1000);
		expect((await counts()).queued).toBe(0);
	});

	test("in chat counts the open chat streams, and a closed one is taken off", async () => {
		signIn(null);
		// A stream that follows only the counts is not in the chat.
		const watcher = await openStream("live-counts");
		await watcher.next();
		expect((await counts()).inChat).toBe(0);
		signIn(ada);
		const adas = await openStream("chat,live-counts");
		// The first read pushed the counts as they stood: read on to the change.
		let seen = await pushed(watcher);
		while (seen.inChat === 0) {
			seen = await pushed(watcher);
		}
		expect(seen.inChat).toBe(1);
		signIn(ben);
		const bens = await openStream("chat");
		expect((await pushed(watcher)).inChat).toBe(2);
		await adas.close();
		expect((await pushed(watcher)).inChat).toBe(1);
		await bens.close();
		await wait(20);
		expect((await counts()).inChat).toBe(0);
	});

	test("a stream that opens the chat is pushed the count that includes itself", async () => {
		signIn(ada);
		// The counts as they stand before anyone opens the chat.
		expect((await counts()).inChat).toBe(0);
		// Either order of the topics: the page asks for them sorted.
		const first = await openStream("chat,live-counts");
		expect((await pushed(first)).inChat).toBe(1);
		signIn(ben);
		const second = await openStream("live-counts,chat");
		expect((await pushed(second)).inChat).toBe(2);
		expect((await pushed(first)).inChat).toBe(2);
		// A stream that left is not sent the count of its own leaving.
		await second.close();
		expect((await pushed(first)).inChat).toBe(1);
		await first.close();
	});

	test("a change is pushed once, and the same numbers are not pushed again", async () => {
		signIn(null);
		const watcher = await openStream("live-counts");
		await watcher.next();
		await heartbeat({ players: 3 });
		expect((await pushed(watcher)).playing).toBe(3);
		advance(30_000);
		await heartbeat({ players: 3, sequence: 2 });
		advance(30_000);
		await heartbeat({ players: 5, sequence: 3 });
		// The next push is the change to 5: the repeat of 3 was not sent.
		expect((await pushed(watcher)).playing).toBe(5);
	});

	test("a new address or a held slot is pushed as a change, never what it is", async () => {
		signIn(null);
		const watcher = await openStream("live-counts");
		await watcher.next();
		await heartbeat({ players: 3 });
		const first = (await pushed(watcher)).servers[0]?.changedAt ?? 0;
		expect(first).toBeGreaterThanOrEqual(START);
		// The same report again is no change: the next push is the one after it.
		advance(30_000);
		await heartbeat({ players: 3, sequence: 2 });

		advance(30_000);
		const moved = { connectAddress: "203.0.113.77:27016", players: 3 };
		await heartbeat({ ...moved, sequence: 3 });
		const event = await watcher.nextOf(LIVE_COUNTS_EVENT);
		expect(JSON.stringify(event)).not.toContain("203.0.113");
		const second = parseLiveCounts(event.data)?.servers[0]?.changedAt ?? 0;
		expect(second).toBeGreaterThanOrEqual(START + 60_000);

		advance(30_000);
		const hold = {
			crewHeld: [ada.steamId],
			crewHeldUntil: new Date(Date.now() + 40_000).toISOString(),
		};
		await heartbeat({ ...moved, ...hold, sequence: 4 });
		const held = await watcher.nextOf(LIVE_COUNTS_EVENT);
		expect(JSON.stringify(held)).not.toContain(ada.steamId);
		const third = parseLiveCounts(held.data)?.servers[0]?.changedAt ?? 0;
		expect(third).toBeGreaterThan(second);

		// The hold ran out since: the next report is a change again.
		advance(60_000);
		await heartbeat({ ...moved, sequence: 5 });
		expect((await pushed(watcher)).servers[0]?.changedAt).toBeGreaterThan(
			third
		);
	});

	test("a slot the queue holds, or lets go, sends the pages to the list again", async () => {
		await heartbeat({ players: 0 });
		const changedAt = async () => (await counts()).servers[0]?.changedAt;
		expect(await changedAt()).toBe(START);
		advance(10_000);
		signIn(ada);
		const joined = await postJson("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(await joined.json()).toMatchObject({
			ticket: { match: { serverId: "teufort-01" } },
		});
		expect(await changedAt()).toBe(START + 10_000);
		advance(10_000);
		await postJson("/api/renown/queue/leave", {});
		expect(await changedAt()).toBe(START + 20_000);
	});

	test("a private server is left out, and an outage answers 503", async () => {
		database.seed("renown_server_access", [
			{ _id: "teufort-01", allow: [], private: true },
		]);
		await heartbeat({ players: 4 });
		expect(await counts()).toMatchObject({ playing: 0, servers: [] });
		downCollections.add("*");
		expect((await request("/api/renown/live-counts")).status).toBe(503);
	});
});
