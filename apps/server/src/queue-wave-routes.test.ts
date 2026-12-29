import { describe, expect, setSystemTime, test } from "bun:test";
import { QUEUE_EVENT } from "@renown/game-data";

import { eventBus } from "./events";
import {
	database,
	heartbeat,
	leader,
	type mercs,
	partyUp,
	post,
	request,
	second,
	signIn,
	status,
	syncToken,
	third,
	usePartyRoutes,
} from "./party-routes-harness";
import { WAVE_FRESH_MS } from "./services/queue-wave";

// Queueing from the site while on a server (#208, services/queue-wave.ts):
// fine between waves, refused in the middle of one. Example data only: the
// mercs and servers are made up.

usePartyRoutes();

type Merc = (typeof mercs)[number];
type Fields = Record<string, unknown>;

const PLAYED_SERVER = "expeditions-01";
const MATCH_SERVER = "teufort-01";
const NOW = Date.parse("2026-12-13T08:00:00.000Z");
const YOU_LINE = "You are in a wave. Queue when it ends.";
const SECOND_LINE = "Example Merc 2 is in a wave. Queue when it ends.";

const later = (ms: number) => setSystemTime(new Date(NOW + ms));

/** The server that can take the queue, with this many mercs on it. */
function openServer(players: number, fields: Fields = {}): void {
	database.clear("renown_server_heartbeats");
	database.seed("renown_server_heartbeats", [
		heartbeat({ players, serverId: MATCH_SERVER, ...fields }),
	]);
}

function onTeam(merc: Merc, index: number, fields: Fields = {}): Fields {
	return {
		alive: true,
		bot: false,
		classId: "soldier",
		credits: 0,
		damage: 0,
		healing: 0,
		name: merc.name,
		steamId: merc.steamId,
		support: 0,
		tankDamage: 0,
		uid: index + 1,
		...fields,
	};
}

/** A server reports its phase and these players. */
async function report(
	phase: "lost" | "setup" | "wave" | "won",
	players: readonly Fields[],
	fields: Fields = {}
): Promise<void> {
	const response = await request("/api/renown/server-live", {
		body: JSON.stringify({
			connectAddress: "203.0.113.10:27017",
			ducksEarned: 0,
			label: "Example Server",
			map: "mvm_decoy",
			maxPlayers: 6,
			missionId: "",
			mode: "rift",
			phase,
			players,
			runId: "run-example",
			serverId: PLAYED_SERVER,
			startedAt: new Date(Date.now() - 30_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 1,
			waveStars: [],
			...fields,
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
}

/** The Play button of one playlist: the queue without a party. */
async function playlistQueue(): Promise<{
	body: { error?: string; ticket?: { onServer?: boolean } | null };
	status: number;
}> {
	const response = await request("/api/renown/queue", {
		body: JSON.stringify({ playlistId: "missions" }),
		headers: { "content-type": "application/json" },
		method: "POST",
	});
	return { body: (await response.json()) as never, status: response.status };
}

const tickets = () => database.documents("renown_queue_tickets");

describe("Queueing while on a server", () => {
	test("a new queue is refused in a wave, and the site is told why", async () => {
		later(0);
		openServer(2);
		await report("wave", [onTeam(leader, 0)]);
		signIn(leader);
		expect((await status()).waveBlock).toBe(YOU_LINE);
		const refused = await post("/queue");
		expect(refused.response.status).toBe(409);
		expect(refused.error).toBe(YOU_LINE);
		const play = await playlistQueue();
		expect(play.status).toBe(409);
		expect(play.body.error).toBe(YOU_LINE);
		expect(tickets()).toHaveLength(0);
	});

	for (const phase of ["setup", "won", "lost"] as const) {
		test(`the queue is open once the wave is over (${phase})`, async () => {
			later(0);
			openServer(2);
			await report("wave", [onTeam(leader, 0)]);
			later(5000);
			await report(phase, [onTeam(leader, 0)]);
			signIn(leader);
			expect((await status()).waveBlock).toBeNull();
			const queued = await post("/queue");
			expect(queued.response.status).toBe(200);
			expect(queued.data.queue?.stage).toBe("ready");
		});
	}

	test("leaving in the middle of a wave opens the queue", async () => {
		later(0);
		openServer(2);
		await report("wave", [onTeam(leader, 0), onTeam(second, 1)]);
		later(5000);
		await report("wave", [onTeam(second, 1)]);
		signIn(leader);
		expect((await post("/queue")).response.status).toBe(200);
	});

	test("a server that went quiet locks nobody out", async () => {
		later(0);
		openServer(2);
		// Its clock runs ahead: only when the report came in counts.
		await report("wave", [onTeam(leader, 0)], {
			syncedAt: new Date(NOW + 240_000).toISOString(),
		});
		signIn(leader);
		later(WAVE_FRESH_MS);
		expect((await status()).waveBlock).toBe(YOU_LINE);
		later(WAVE_FRESH_MS + 1);
		expect((await status()).waveBlock).toBeNull();
		openServer(2);
		expect((await post("/queue")).response.status).toBe(200);
	});

	test("a merc still joining or in spectator is not in the wave", async () => {
		later(0);
		openServer(2);
		await report("wave", [
			onTeam(second, 0),
			onTeam(leader, 1, { team: "spectator" }),
		]);
		signIn(leader);
		expect((await status()).waveBlock).toBeNull();
		expect((await post("/queue")).response.status).toBe(200);
	});

	test("a party member in a wave holds the queue, and the leader sees who", async () => {
		later(0);
		openServer(2);
		await partyUp(second, third);
		await report("wave", [onTeam(second, 0)]);
		signIn(leader);
		expect((await status()).waveBlock).toBe(SECOND_LINE);
		const refused = await post("/queue");
		expect(refused.response.status).toBe(409);
		expect(refused.error).toBe(SECOND_LINE);
		expect(tickets()).toHaveLength(0);
		later(2000);
		await report("wave", [onTeam(second, 0), onTeam(third, 1)]);
		expect((await status()).waveBlock).toBe(
			"Example Merc 2 and Example Merc 3 are in a wave. Queue when it ends."
		);
		signIn(second);
		expect((await status()).waveBlock).toBe(
			"You and Example Merc 3 are in a wave. Queue when it ends."
		);
		later(4000);
		await report("setup", [onTeam(second, 0), onTeam(third, 1)]);
		signIn(leader);
		expect((await post("/queue")).response.status).toBe(200);
		expect(tickets()).toHaveLength(3);
	});

	test("a place in line stays when the next wave starts", async () => {
		later(0);
		// Full: the queue searches.
		openServer(6);
		await report("setup", [onTeam(leader, 0)]);
		signIn(leader);
		const first = await playlistQueue();
		expect(first.status).toBe(200);
		// The site opens no TF2 by itself over the game they are in.
		expect(first.body.ticket?.onServer).toBe(true);
		later(5000);
		await report("wave", [onTeam(leader, 0)]);
		expect((await playlistQueue()).status).toBe(200);
		expect(tickets()).toHaveLength(1);
		signIn(second);
		expect((await playlistQueue()).body.ticket?.onServer).toBe(false);
	});

	test("the way back to a match is never closed by a wave", async () => {
		later(0);
		openServer(2);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		later(5000);
		await report("wave", [onTeam(leader, 0)], { serverId: MATCH_SERVER });
		const matched = await status();
		expect(matched.queue?.match?.serverId).toBe(MATCH_SERVER);
		expect(matched.waveBlock).toBeNull();
	});

	test("a merc who dropped out of a run is offered the way back", async () => {
		later(0);
		openServer(1, {
			crewHeld: [leader.steamId],
			crewHeldUntil: new Date(NOW + 180_000),
		});
		// The server has not noticed the lost connection yet.
		await report("wave", [onTeam(leader, 0)], { serverId: MATCH_SERVER });
		signIn(leader);
		const dropped = await status();
		expect(dropped.waveBlock).toBe(YOU_LINE);
		expect(dropped.rejoin?.serverId).toBe(MATCH_SERVER);
	});

	test("the site is told at once when a wave starts and ends", async () => {
		later(0);
		let told = 0;
		const subscription = eventBus().subscribe(
			[`queue:${leader.steamId}`],
			(event) => {
				told += event.type === QUEUE_EVENT ? 1 : 0;
			}
		);
		const counts: number[] = [];
		for (const phase of ["setup", "wave", "wave", "won", "setup"] as const) {
			await report(phase, [onTeam(leader, 0)]);
			counts.push(told);
		}
		await report("wave", [onTeam(leader, 0)]);
		// The last merc left in the middle of the wave.
		await report("wave", []);
		counts.push(told);
		subscription.unsubscribe();
		expect(counts).toEqual([0, 1, 1, 2, 2, 4]);
	});
});
