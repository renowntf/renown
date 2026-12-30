import { describe, expect, test } from "bun:test";

import type { StoredServerHeartbeat } from "./domain";
import {
	hasHeldSlot,
	heartbeatPlaylistId,
	queuePlaylistId,
	lobbyPlaylist,
	MATCH_HOLD_MS,
	PARTY_WAIT_MS,
	planPlaylist,
	publicTicket,
	type StoredQueueTicket,
	TICKET_IDLE_MS,
	ticketsInLine,
} from "./matchmaking";

const NOW = Date.parse("2026-11-28T12:00:00.000Z");
const IDLE_FLEET = { etaSeconds: null, state: "idle" } as const;

function server(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_mannworks",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players: 0,
		playlistId: "missions",
		sequence: 1,
		serverId: "missions-01",
		status: "live",
		syncedAt: new Date(NOW),
		...fields,
	};
}

/** Example tickets: `order` is the place in line, 1 being the oldest. */
function ticket(
	order: number,
	fields: Partial<StoredQueueTicket> = {}
): StoredQueueTicket {
	return {
		_id: `7656119800000000${order}`,
		displayName: `Example Merc ${order}`,
		expiresAt: new Date(NOW + 300_000),
		joinedAt: new Date(NOW - 60_000 + order * 1000),
		playlistId: "missions",
		seenAt: new Date(NOW),
		userId: `user-${order}`,
		...fields,
	};
}

function held(order: number, serverId: string, endsIn: number) {
	return ticket(order, {
		match: {
			connectAddress: "203.0.113.5:27015",
			expiresAt: new Date(NOW + endsIn),
			label: "Example Missions",
			serverId,
		},
	});
}

describe("planPlaylist", () => {
	test("seats the oldest tickets first and leaves the rest waiting in order", () => {
		const tickets = [ticket(1), ticket(2), ticket(3)];
		const plan = planPlaylist(
			"missions",
			{ heartbeats: [server({ players: 4 })], held: [], tickets },
			NOW
		);
		expect(plan.openSlots).toBe(2);
		const ids = tickets.map((waiting) => waiting._id);
		expect([...plan.seats.keys()]).toEqual(ids.slice(0, 2));
		expect(plan.unseated.map((waiting) => waiting._id)).toEqual(ids.slice(2));
		expect(plan.waiting).toHaveLength(3);
	});

	test("fills the busiest server first so players land together", () => {
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [
					server({ players: 1, serverId: "missions-01" }),
					server({ players: 4, serverId: "missions-02" }),
				],
				held: [],
				tickets: [ticket(1), ticket(2), ticket(3)],
			},
			NOW
		);
		expect([...plan.seats.values()].map((seat) => seat.serverId)).toEqual([
			"missions-02",
			"missions-02",
			"missions-01",
		]);
	});

	test("a held slot counts as taken until its hold ends", () => {
		const heartbeats = [server({ players: 5 })];
		const kept = planPlaylist(
			"missions",
			{
				heartbeats,
				held: [held(9, "missions-01", 60_000)],
				tickets: [ticket(1)],
			},
			NOW
		);
		expect(kept.openSlots).toBe(0);
		expect(kept.seats.size).toBe(0);

		const ended = planPlaylist(
			"missions",
			{
				heartbeats,
				held: [held(9, "missions-01", -1)],
				tickets: [ticket(1)],
			},
			NOW
		);
		expect(ended.seats.size).toBe(1);
	});

	test("a held slot is not counted twice once its player is on the server", () => {
		const heldAt = (order: number, playersAtHold?: number) =>
			ticket(order, {
				match: {
					connectAddress: "203.0.113.5:27015",
					expiresAt: new Date(NOW + 60_000),
					label: "Example Missions",
					serverId: "missions-01",
					...(playersAtHold === undefined ? {} : { playersAtHold }),
				},
			});
		const open = (players: number, held: StoredQueueTicket[]) =>
			planPlaylist(
				"missions",
				{ heartbeats: [server({ players })], held, tickets: [] },
				NOW
			).openSlots;

		// Three slots held on an empty server of six: three stay open while
		// the three players trickle in, and after all of them are there.
		const three = [heldAt(1, 0), heldAt(2, 0), heldAt(3, 0)];
		expect(open(0, three)).toBe(3);
		expect(open(1, three)).toBe(3);
		expect(open(3, three)).toBe(3);
		// A fourth player came in without the queue.
		expect(open(4, three)).toBe(2);

		// Slots held at different times: the oldest sets the count.
		expect(open(2, [heldAt(1, 0), heldAt(2, 1)])).toBe(4);
		// Players left since the slot was held: the slot is still held.
		expect(open(1, [heldAt(1, 3)])).toBe(4);
		// A slot held by an older version has no count and stays taken.
		expect(open(4, [heldAt(1)])).toBe(1);
	});

	test("never seats more players than a server has room for", () => {
		const tickets = Array.from({ length: 12 }, (_, index) => ticket(index + 1));
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [server({ maxPlayers: 6, players: 2 })],
				held: [held(20, "missions-01", 30_000)],
				tickets,
			},
			NOW
		);
		expect(plan.seats.size).toBe(3);
		expect(plan.unseated).toHaveLength(9);
	});

	test("ignores busy servers of other playlists, full servers and servers without an address", () => {
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [
					server({
						mode: "expedition",
						players: 2,
						playlistId: "expeditions",
						serverId: "expeditions-01",
					}),
					server({ players: 6, serverId: "missions-full" }),
					server({ connectAddress: null, serverId: "missions-hidden" }),
				],
				held: [],
				tickets: [ticket(1), ticket(2, { playlistId: "expeditions" })],
			},
			NOW
		);
		expect(plan.servers).toBe(2);
		expect(plan.openSlots).toBe(0);
		expect(plan.seats.size).toBe(0);
		expect(plan.waiting.map((waiting) => waiting._id)).toEqual([ticket(1)._id]);
	});

	test("a ticket that already has a slot does not wait again", () => {
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [server()],
				held: [],
				tickets: [held(1, "missions-01", -1), ticket(2)],
			},
			NOW
		);
		expect(plan.waiting.map((waiting) => waiting._id)).toEqual([ticket(2)._id]);
	});
});

describe("queuePlaylistId", () => {
	test("an AOT server with no playlist is not taken for Missions", () => {
		expect(
			queuePlaylistId({ map: "ctf_2fort", mode: "rift", playlistId: null })
		).toBe(null);
		expect(
			queuePlaylistId({
				map: "mvm_coaltown",
				mode: "rift",
				playlistId: null,
				serverType: "aot",
			})
		).toBe(null);
		expect(queuePlaylistId({ mode: "aot", playlistId: undefined })).toBe(null);
		expect(
			queuePlaylistId({ map: "mvm_coaltown", mode: "rift", playlistId: null })
		).toBe("missions");
		expect(
			queuePlaylistId({ map: "ctf_2fort", mode: "rift", playlistId: "raid" })
		).toBe("raid");
	});
});

describe("heartbeatPlaylistId", () => {
	test("a server older than playlists runs the default one for its mode", () => {
		expect(heartbeatPlaylistId({ mode: "rift", playlistId: undefined })).toBe(
			"missions"
		);
		expect(heartbeatPlaylistId({ mode: "expedition", playlistId: null })).toBe(
			"expeditions"
		);
		expect(heartbeatPlaylistId({ mode: "rift", playlistId: "blitz" })).toBe(
			"blitz"
		);
	});
});

describe("what players see", () => {
	const snapshot = {
		heartbeats: [server({ players: 5 })],
		held: [],
		tickets: [ticket(1), ticket(2), ticket(3)],
	};
	const plan = planPlaylist("missions", snapshot, NOW);

	test("the lobby counts the queue before and after the seats", () => {
		expect(lobbyPlaylist("missions", plan, IDLE_FLEET, false)).toEqual({
			etaSeconds: null,
			fleet: "idle",
			openSlots: 1,
			playlistId: "missions",
			pool: 1,
			queued: 3,
			servers: 1,
		});
		expect(lobbyPlaylist("missions", plan, IDLE_FLEET, true)).toMatchObject({
			openSlots: 0,
			queued: 2,
		});
	});

	test("the lobby shows a start time only while a server starts", () => {
		const starting = { etaSeconds: 90, state: "starting" } as const;
		expect(lobbyPlaylist("missions", plan, starting, true).etaSeconds).toBe(90);
		const busy = { etaSeconds: 90, state: "busy" } as const;
		expect(lobbyPlaylist("missions", plan, busy, true).etaSeconds).toBeNull();
	});

	test("a seated player gets a slot held for two minutes", () => {
		const seated = publicTicket(ticket(1), plan, IDLE_FLEET, NOW);
		expect(seated.stage).toBe("ready");
		expect(seated.position).toBe(0);
		expect(seated.match).toEqual({
			connectAddress: "203.0.113.5:27015",
			expiresAt: new Date(NOW + MATCH_HOLD_MS).toISOString(),
			label: "Example Missions",
			serverId: "missions-01",
		});
	});

	test("a waiting player gets a place and the names ahead in line", () => {
		const waiting = publicTicket(ticket(3), plan, IDLE_FLEET, NOW);
		expect(waiting.stage).toBe("searching");
		expect(waiting.position).toBe(2);
		expect(waiting.match).toBeNull();
		expect(waiting.mercs).toEqual(["Example Merc 2", "Example Merc 3"]);
	});

	test("a waiting player sees a server start with its time", () => {
		const starting = publicTicket(
			ticket(2),
			plan,
			{ etaSeconds: 120, state: "starting" },
			NOW
		);
		expect(starting.stage).toBe("starting");
		expect(starting.etaSeconds).toBe(120);
	});

	test("a slot held earlier is kept until it ends", () => {
		const earlier = held(7, "missions-01", 45_000);
		const kept = publicTicket(earlier, plan, IDLE_FLEET, NOW);
		expect(kept.stage).toBe("ready");
		expect(kept.match?.expiresAt).toBe(new Date(NOW + 45_000).toISOString());
		expect(hasHeldSlot(earlier, NOW)).toBe(true);
		expect(hasHeldSlot(held(7, "missions-01", 0), NOW)).toBe(false);
		expect(hasHeldSlot(ticket(1), NOW)).toBe(false);
	});
});

describe("A party member who went quiet", () => {
	/** A member of the example party who last asked this long ago. */
	const member = (
		order: number,
		silentMs: number,
		fields: Partial<StoredQueueTicket> = {}
	) =>
		ticket(order, {
			partyId: "example-party",
			seenAt: new Date(NOW - silentMs),
			...fields,
		});
	/** The plan for a live server with room for everyone. */
	const planFor = (...tickets: StoredQueueTicket[]) =>
		planPlaylist(
			"missions",
			{
				heartbeats: [server()],
				held: [],
				tickets: ticketsInLine(tickets, NOW),
			},
			NOW
		);
	const LATE = TICKET_IDLE_MS + 1000;

	test("is waited for, and the players behind go on", () => {
		const plan = planFor(member(1, 0), member(2, LATE), ticket(3));
		expect([...plan.seats.keys()]).toEqual([ticket(3)._id]);
		expect([...plan.awaiting]).toEqual([ticket(1)._id, ticket(2)._id]);
		expect(plan.unseated.map((waiting) => waiting._id)).toEqual([
			ticket(1)._id,
			ticket(2)._id,
		]);
	});

	test("is waited for until the wait is over", () => {
		const last = planFor(member(1, 0), member(2, PARTY_WAIT_MS));
		expect(last.seats.size).toBe(0);
		const over = planFor(member(1, 0), member(2, PARTY_WAIT_MS + 1));
		expect([...over.seats.keys()]).toEqual([ticket(1)._id]);
		expect(over.awaiting.size).toBe(0);
	});

	test("is not waited for once they closed the page", () => {
		const closedAt = new Date(NOW - LATE);
		const plan = planFor(member(1, 0), member(2, LATE, { closedAt }));
		expect([...plan.seats.keys()]).toEqual([ticket(1)._id]);
	});

	test("keeps their place when their hidden tab asks once a minute", () => {
		const plan = planFor(member(1, 0), member(2, 60_000, { slow: true }));
		expect([...plan.seats.keys()]).toEqual([ticket(1)._id, ticket(2)._id]);
	});

	test("is passed over like anyone when nobody of the party is there", () => {
		expect(ticketsInLine([member(1, LATE), member(2, LATE)], NOW)).toEqual([]);
	});

	test("a player alone is passed over after the usual time", () => {
		const alone = ticket(1, { seenAt: new Date(NOW - LATE), slow: true });
		expect(ticketsInLine([alone, ticket(2)], NOW)).toEqual([ticket(2)]);
	});
});
