import { describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	heartbeat,
	leader,
	partyUp,
	post,
	request,
	second,
	signIn,
	syncToken,
	usePartyRoutes,
} from "./party-routes-harness";

// Backfill before a run: the heartbeat answer names the queued mercs on
// their way to the server, so it can hold its ready-up for them a little
// (plugin renown/inbound.inc). Example data only.

usePartyRoutes();

const NOW = Date.parse("2026-12-04T08:00:00.000Z");
let sequence = 1;

function nextSequence(): number {
	sequence += 1;
	return sequence;
}

/** The game server's heartbeat, and the mercs its answer says are coming. */
async function inbound(players = 2): Promise<string[]> {
	const response = await request("/api/renown/server-heartbeat", {
		body: JSON.stringify({
			connectAddress: "203.0.113.5:27015",
			label: "Example Missions",
			map: "mvm_example",
			maxPlayers: 6,
			missionId: "",
			mode: "rift",
			players,
			playlistId: "missions",
			sequence: nextSequence(),
			serverId: "teufort-01",
			status: "starting",
			syncedAt: new Date().toISOString(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
	return ((await response.json()) as { inbound: string[] }).inbound;
}

describe("mercs on their way", () => {
	test("a squad's ready match names its mercs until they arrive", async () => {
		setSystemTime(new Date(NOW));
		database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		expect((await inbound()).sort()).toEqual(
			[leader.steamId, second.steamId].sort()
		);

		const query = new URLSearchParams({
			serverId: "teufort-01",
			steamId: leader.steamId,
		});
		await request(`/api/renown/player-config?${query}`, {
			headers: { authorization: `Bearer ${syncToken}` },
		});
		expect(await inbound(3)).toEqual([second.steamId]);
	});

	test("a server nobody is queued for waits for nobody", async () => {
		setSystemTime(new Date(NOW));
		signIn(leader);
		expect(await inbound()).toEqual([]);
	});
});
