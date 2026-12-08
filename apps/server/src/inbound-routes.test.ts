import { describe, expect, setSystemTime, test } from "bun:test";

import { JOIN_SETTLE_MS } from "./matchmaking";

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

// Backfill before a run: the heartbeat answer names the queue's roster for
// the server, every merc it holds a slot for (`queued`) and those still on
// their way (`inbound`), so it can wait for them and then start the wave by
// itself (plugin renown/inbound.inc, renown/auto_ready.inc). Example data
// only.

usePartyRoutes();

const NOW = Date.parse("2026-12-04T08:00:00.000Z");
let sequence = 1;

function nextSequence(): number {
	sequence += 1;
	return sequence;
}

interface Roster {
	inbound: string[];
	queued: string[];
}

/** The game server's heartbeat, and the roster its answer names. */
async function roster(players = 2): Promise<Roster> {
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
	const answer = (await response.json()) as Roster;
	return {
		inbound: answer.inbound.sort((a, b) => a.localeCompare(b)),
		queued: answer.queued.sort((a, b) => a.localeCompare(b)),
	};
}

/** The game server asks for a merc's settings, which notes the arrival. */
async function arrive(steamId: string): Promise<void> {
	const query = new URLSearchParams({ serverId: "teufort-01", steamId });
	await request(`/api/renown/player-config?${query}`, {
		headers: { authorization: `Bearer ${syncToken}` },
	});
}

describe("mercs on their way", () => {
	test("a squad's ready match names its mercs until they arrive", async () => {
		setSystemTime(new Date(NOW));
		database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		const both = [leader.steamId, second.steamId].sort((a, b) =>
			a.localeCompare(b)
		);
		expect(await roster()).toEqual({ inbound: both, queued: both });

		await arrive(leader.steamId);
		// The merc who is in stays on the roster: the server knows the queue
		// sent them, so it may start the wave by itself.
		expect(await roster(3)).toEqual({
			inbound: [second.steamId],
			queued: both,
		});
	});

	test("an arrived merc leaves the roster once the queue lets go of the slot", async () => {
		setSystemTime(new Date(NOW));
		database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
		await partyUp(second);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		await arrive(leader.steamId);
		setSystemTime(new Date(NOW + JOIN_SETTLE_MS + 1000));
		expect(await roster(3)).toEqual({
			inbound: [second.steamId],
			queued: [second.steamId],
		});
	});

	test("a server nobody is queued for waits for nobody", async () => {
		setSystemTime(new Date(NOW));
		signIn(leader);
		expect(await roster()).toEqual({ inbound: [], queued: [] });
	});
});
