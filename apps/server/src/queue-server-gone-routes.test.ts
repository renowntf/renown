import { describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	heartbeat,
	leader,
	partyUp,
	post,
	second,
	signIn,
	status,
	usePartyRoutes,
} from "./party-routes-harness";

// A server that stops reporting after the queue found a match on it, before
// the mercs joined (#909): they go back in line with their place.
// Example data only: the mercs and servers are made up.

usePartyRoutes();

const NOW = Date.parse("2026-12-13T08:00:00.000Z");
const SECOND = 1000;
const HEARTBEATS = "renown_server_heartbeats";

function clockAt(ms: number): void {
	setSystemTime(new Date(NOW + ms));
}

/** Only this server reports, at the time it is now. */
function serverReports(serverId: string): void {
	database.clear(HEARTBEATS);
	database.seed(HEARTBEATS, [heartbeat({ players: 2, serverId })]);
}

/** The merc's ready notices the bell still shows. */
function openReady(steamId: string): unknown[] {
	return database
		.documents("renown_notifications")
		.filter(
			(doc) =>
				doc.kind === "queue_ready" &&
				doc.steamId === steamId &&
				((doc.visibleUntil as Date | undefined)?.getTime() ?? 0) > Date.now()
		);
}

describe("a server that dies after the match is found", () => {
	test("the party searches on with its place, and gets the next server", async () => {
		clockAt(0);
		serverReports("teufort-01");
		await partyUp(second);
		const found = (await post("/queue")).data.queue;
		expect(found?.stage).toBe("ready");

		// Quiet for two minutes: it may be a slow map change.
		clockAt(120 * SECOND);
		expect((await status()).queue?.stage).toBe("ready");
		signIn(second);
		expect((await status()).queue?.stage).toBe("ready");

		clockAt(181 * SECOND);
		const waiting = (await status()).queue;
		expect(waiting?.stage).toBe("searching");
		expect(waiting?.match).toBeNull();
		expect(waiting?.joinedAt).toBe(found?.joinedAt ?? "");
		signIn(leader);
		expect((await status()).queue?.stage).toBe("searching");
		expect(openReady(leader.steamId)).toEqual([]);
		expect(openReady(second.steamId)).toEqual([]);

		clockAt(190 * SECOND);
		serverReports("teufort-02");
		for (const merc of [leader, second]) {
			signIn(merc);
			const next = (await status()).queue;
			expect(next?.stage).toBe("ready");
			expect(next?.match?.serverId).toBe("teufort-02");
		}
	});

	test("a server that reports again in time keeps the match", async () => {
		clockAt(0);
		serverReports("teufort-01");
		signIn(leader);
		const found = (await post("/queue")).data.queue;
		clockAt(170 * SECOND);
		serverReports("teufort-01");
		clockAt(200 * SECOND);
		const kept = (await status()).queue;
		expect(kept?.stage).toBe("ready");
		expect(kept?.match).toEqual(found?.match ?? null);
	});
});
