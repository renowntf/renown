import { describe, expect, setSystemTime, test } from "bun:test";
import type { PartyStatus } from "@renown/game-data";

import { JOIN_SETTLE_MS } from "./matchmaking";

import {
	database,
	heartbeat,
	leader,
	mercs,
	partyUp,
	post,
	request,
	second,
	signIn,
	status,
	syncToken,
	usePartyRoutes,
} from "./party-routes-harness";

// The party answer says which members the game server saw arrive on the
// party's match (PartyMember `arrived`): the only fact the lineup's green
// check is drawn from. Example data only.

usePartyRoutes();

const NOW = Date.parse("2026-12-08T08:00:00.000Z");
const TICKETS = "renown_queue_tickets";

/** The game server asks for a merc's settings, which notes the arrival. */
async function arrive(steamId: string, serverId = "teufort-01"): Promise<void> {
	const query = new URLSearchParams({ serverId, steamId });
	const response = await request(`/api/renown/player-config?${query}`, {
		headers: { authorization: `Bearer ${syncToken}` },
	});
	expect(response.status).toBeLessThan(500);
}

/** Each member's `arrived`, by Steam ID, as the signed-in player sees it. */
function arrivals(answer: PartyStatus): Record<string, boolean | undefined> {
	return Object.fromEntries(
		(answer.party?.members ?? []).map((member) => [
			member.steamId,
			member.arrived,
		])
	);
}

/** The leader and `second` queue together and get slots on teufort-01. */
async function pairMatched(): Promise<void> {
	setSystemTime(new Date(NOW));
	database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
	await partyUp(second);
	const queued = await post("/queue");
	expect(queued.data.queue?.stage).toBe("ready");
	expect(queued.data.queue?.match?.serverId).toBe("teufort-01");
}

describe("who of the party is in the server", () => {
	test("a member the game server saw arrive is the only one arrived", async () => {
		await pairMatched();
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: false,
			[second.steamId]: false,
		});

		await arrive(leader.steamId);
		const seen = {
			[leader.steamId]: true,
			[second.steamId]: false,
		};
		expect(arrivals(await status())).toEqual(seen);
		signIn(second);
		expect(arrivals(await status())).toEqual(seen);
	});

	test("an arrival on another server does not count", async () => {
		await pairMatched();
		await arrive(leader.steamId);
		// The leader's ticket now holds a slot elsewhere, arrival and all.
		await database
			.collection(TICKETS)
			.updateOne(
				{ _id: leader.steamId },
				{ $set: { "match.serverId": "teufort-02" } }
			);
		signIn(second);
		const answer = await status();
		expect(answer.queue?.match?.serverId).toBe("teufort-01");
		expect(arrivals(answer)).toEqual({
			[leader.steamId]: false,
			[second.steamId]: false,
		});
	});

	test("an arrival whose hold ran out does not count", async () => {
		await pairMatched();
		await arrive(leader.steamId);
		setSystemTime(new Date(NOW + JOIN_SETTLE_MS + 1000));
		signIn(second);
		const answer = await status();
		// The second merc still holds their slot; the leader's ticket is done.
		expect(answer.queue?.stage).toBe("ready");
		expect(arrivals(answer)).toEqual({
			[leader.steamId]: false,
			[second.steamId]: false,
		});
	});

	test("an arrival on a ticket of another party does not count", async () => {
		await pairMatched();
		await arrive(leader.steamId);
		await database
			.collection(TICKETS)
			.updateOne({ _id: leader.steamId }, { $set: { partyId: "elsewhere" } });
		signIn(second);
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: false,
			[second.steamId]: false,
		});
	});

	test("a member of another party never gets this party's fact", async () => {
		const [, , , fourth, fifth] = mercs as [
			unknown,
			unknown,
			unknown,
			(typeof mercs)[number],
			(typeof mercs)[number],
		];
		await pairMatched();
		// A second party on the same server.
		signIn(fourth);
		const code = (await post("/create")).data.party?.code ?? "";
		signIn(fifth);
		expect((await post("/join", { code })).response.status).toBe(200);
		signIn(fourth);
		expect((await post("/queue")).data.queue?.match?.serverId).toBe(
			"teufort-01"
		);

		await arrive(leader.steamId);
		signIn(fourth);
		const other = await status();
		expect(arrivals(other)).toEqual({
			[fourth.steamId]: false,
			[fifth.steamId]: false,
		});
		expect(JSON.stringify(other.party)).not.toContain(leader.steamId);

		await arrive(fourth.steamId);
		signIn(second);
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: true,
			[second.steamId]: false,
		});
	});

	test("a party of one is never arrived", async () => {
		setSystemTime(new Date(NOW));
		database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
		await partyUp();
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		await arrive(leader.steamId);
		const answer = await status();
		expect(answer.queue?.stage).toBe("ready");
		expect(arrivals(answer)).toEqual({ [leader.steamId]: false });
	});
});
