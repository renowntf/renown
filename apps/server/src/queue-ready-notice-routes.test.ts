import { describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	heartbeat,
	leader,
	partyUp,
	post,
	second,
	signIn,
	usePartyRoutes,
} from "./party-routes-harness";

// The "match is ready" notice once the merc leaves the queue: it is closed,
// so it never comes back to send them to a slot that is gone.
// Example data only: the mercs and servers are made up.

usePartyRoutes();

const NOW = Date.parse("2026-12-13T08:00:00.000Z");

function liveServer(): void {
	database.clear("renown_server_heartbeats");
	database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
}

/** The merc's ready notices the bell still shows. */
function openReady(steamId: string): unknown[] {
	return database.documents("renown_notifications").filter((doc) => {
		const visibleUntil = doc.visibleUntil as Date | undefined;
		return (
			doc.kind === "queue_ready" &&
			doc.steamId === steamId &&
			doc.readAt === null &&
			(visibleUntil?.getTime() ?? 0) > Date.now()
		);
	});
}

describe("the match is ready notice", () => {
	test("a merc who leaves the queue no longer has it", async () => {
		setSystemTime(new Date(NOW));
		liveServer();
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		expect(openReady(leader.steamId)).toHaveLength(1);

		setSystemTime(new Date(NOW + 20_000));
		expect((await post("/queue/leave")).response.status).toBe(200);
		expect(openReady(leader.steamId)).toEqual([]);
	});

	test("a party that leaves takes it from every member", async () => {
		setSystemTime(new Date(NOW));
		liveServer();
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		expect(openReady(leader.steamId)).toHaveLength(1);
		expect(openReady(second.steamId)).toHaveLength(1);

		setSystemTime(new Date(NOW + 20_000));
		expect((await post("/queue/leave")).response.status).toBe(200);
		expect(openReady(leader.steamId)).toEqual([]);
		expect(openReady(second.steamId)).toEqual([]);
	});
});
