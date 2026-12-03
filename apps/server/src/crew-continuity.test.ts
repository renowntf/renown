import { describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import {
	CREW_HOLD_MAX_MS,
	crewHold,
	crewRejoin,
	planPlaylist,
	type StoredQueueTicket,
} from "./matchmaking";

// Example data only: the mercs, servers and missions below are made up.

const NOW = Date.parse("2026-11-29T12:00:00.000Z");
const CREW_A = "76561198000000101";
const CREW_B = "76561198000000102";

const DECOY: PlaylistEntry = {
	id: "missions:mvm_decoy_advanced.pop",
	mapId: "mvm_decoy",
	popfile: "mvm_decoy_advanced.pop",
} as PlaylistEntry;
const COAL: PlaylistEntry = {
	id: "missions:mvm_coaltown_advanced.pop",
	mapId: "mvm_coaltown",
	popfile: "mvm_coaltown_advanced.pop",
} as PlaylistEntry;

function server(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_decoy",
		maxPlayers: 6,
		missionId: "mvm_decoy_advanced-pop",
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

/** A server that holds slots for the given mercs for five more minutes. */
function crewServer(
	crewHeld: readonly string[],
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return server({
		crewHeld,
		crewHeldUntil: new Date(NOW + 300_000),
		...fields,
	});
}

function ticket(
	steamId: string,
	fields: Partial<StoredQueueTicket> = {}
): StoredQueueTicket {
	return {
		_id: steamId,
		displayName: `Example Merc ${steamId.slice(-3)}`,
		expiresAt: new Date(NOW + 300_000),
		joinedAt: new Date(NOW - 30_000),
		playlistId: "missions",
		seenAt: new Date(NOW),
		userId: `user-${steamId.slice(-3)}`,
		...fields,
	};
}

describe("crewHold", () => {
	test("keeps who a server holds slots for, without repeats", () => {
		const hold = crewHold(
			{
				crewHeld: [CREW_A, CREW_B, CREW_A],
				crewHeldUntil: new Date(NOW + 300_000).toISOString(),
			},
			NOW
		);
		expect(hold.crewHeld).toEqual([CREW_A, CREW_B]);
		expect(hold.crewHeldUntil?.getTime()).toBe(NOW + 300_000);
	});

	test("a hold that ended, has no end or names nobody is none", () => {
		const none = { crewHeld: [], crewHeldUntil: null };
		expect(crewHold({}, NOW)).toEqual(none);
		expect(crewHold({ crewHeld: [CREW_A] }, NOW)).toEqual(none);
		expect(
			crewHold(
				{
					crewHeld: [CREW_A],
					crewHeldUntil: new Date(NOW - 1000).toISOString(),
				},
				NOW
			)
		).toEqual(none);
		expect(
			crewHold(
				{ crewHeld: [], crewHeldUntil: new Date(NOW + 1000).toISOString() },
				NOW
			)
		).toEqual(none);
	});

	test("a server cannot hold slots for longer than the limit", () => {
		const hold = crewHold(
			{
				crewHeld: [CREW_A],
				crewHeldUntil: new Date(NOW + 86_400_000).toISOString(),
			},
			NOW
		);
		expect(hold.crewHeldUntil?.getTime()).toBe(NOW + CREW_HOLD_MAX_MS);
	});
});

describe("planPlaylist with a crew", () => {
	test("held crew slots are taken for everyone else", () => {
		const strangers = [
			ticket("76561198000000001"),
			ticket("76561198000000002"),
		];
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [crewServer([CREW_A, CREW_B], { players: 3 })],
				held: [],
				tickets: strangers,
			},
			NOW
		);
		expect(plan.openSlots).toBe(1);
		expect([...plan.seats.keys()]).toEqual(["76561198000000001"]);
	});

	test("a crew member gets back on a server that is full for others", () => {
		const stranger = ticket("76561198000000001", {
			joinedAt: new Date(NOW - 60_000),
		});
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [crewServer([CREW_A, CREW_B], { players: 4 })],
				held: [],
				tickets: [stranger, ticket(CREW_A)],
			},
			NOW
		);
		expect(plan.openSlots).toBe(0);
		expect([...plan.seats.keys()]).toEqual([CREW_A]);
		expect(plan.seats.get(CREW_A)).toMatchObject({
			preparing: false,
			serverId: "missions-01",
		});
		// The other held slot still counts, so a returning merc is not taken
		// for the player of this one.
		expect(plan.seats.get(CREW_A)?.players).toBe(5);
	});

	test("a crew member goes back to the crew over a busier server or a wanted mission", () => {
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [
					crewServer([CREW_A], { players: 2, serverId: "missions-01" }),
					server({
						map: "mvm_coaltown",
						missionId: "mvm_coaltown_advanced-pop",
						players: 5,
						serverId: "missions-02",
					}),
				],
				held: [],
				tickets: [ticket(CREW_A, { entryIds: [COAL.id] })],
			},
			NOW,
			{ entries: [DECOY, COAL] }
		);
		expect(plan.seats.get(CREW_A)).toMatchObject({
			order: null,
			serverId: "missions-01",
		});
	});

	test("a party with a crew member stays with that crew when it fits", () => {
		const party = [
			ticket(CREW_A, { partyId: "party-1" }),
			ticket("76561198000000003", { partyId: "party-1" }),
		];
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [
					crewServer([CREW_A], { players: 4, serverId: "missions-01" }),
					server({ players: 0, serverId: "missions-02" }),
				],
				held: [],
				tickets: party,
			},
			NOW
		);
		expect(plan.seats.get(CREW_A)?.serverId).toBe("missions-01");
		expect(plan.seats.get("76561198000000003")?.serverId).toBe("missions-01");
	});

	test("a server whose crew is loading in is not empty and gets no order", () => {
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [crewServer([CREW_A, CREW_B, "76561198000000103"])],
				held: [],
				tickets: [ticket("76561198000000001", { entryIds: [COAL.id] })],
			},
			NOW,
			{ entries: [DECOY, COAL] }
		);
		expect(plan.seats.size).toBe(0);
		expect(plan.openSlots).toBe(3);
	});

	test("a hold that ended frees the slots", () => {
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [
					crewServer([CREW_A, CREW_B], {
						crewHeldUntil: new Date(NOW - 1000),
						players: 4,
					}),
				],
				held: [],
				tickets: [ticket("76561198000000001")],
			},
			NOW
		);
		expect(plan.openSlots).toBe(2);
		expect(plan.seats.has("76561198000000001")).toBe(true);
	});

	test("a crew member with a queue slot on the server is not counted twice", () => {
		const back = ticket(CREW_A, {
			match: {
				connectAddress: "203.0.113.5:27015",
				expiresAt: new Date(NOW + 120_000),
				label: "Example Missions",
				playersAtHold: 4,
				serverId: "missions-01",
			},
		});
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [crewServer([CREW_A], { players: 4 })],
				held: [back],
				tickets: [ticket("76561198000000001")],
			},
			NOW
		);
		// Six slots: four players, one held through the queue for the crew
		// member, one open.
		expect(plan.openSlots).toBe(1);
		expect(plan.seats.has("76561198000000001")).toBe(true);
	});
});

describe("crewRejoin", () => {
	const entriesOf = () => [DECOY, COAL];

	test("offers a crew member the way back to the server and its mission", () => {
		const rejoin = crewRejoin(
			CREW_A,
			[server({ serverId: "missions-02" }), crewServer([CREW_A, CREW_B])],
			entriesOf,
			NOW
		);
		expect(rejoin).toEqual({
			connectAddress: "203.0.113.5:27015",
			entryId: DECOY.id,
			expiresAt: new Date(NOW + 300_000),
			label: "Example Missions",
			// Where it runs and how to time its ping: this server does not say.
			location: null,
			mapId: "mvm_decoy",
			pingUrl: null,
			playlistId: "missions",
			serverId: "missions-01",
		});
	});

	test("offers nothing to others, after the hold, or from a silent server", () => {
		expect(
			crewRejoin("76561198000000001", [crewServer([CREW_A])], entriesOf, NOW)
		).toBeNull();
		expect(
			crewRejoin(
				CREW_A,
				[crewServer([CREW_A], { crewHeldUntil: new Date(NOW - 1) })],
				entriesOf,
				NOW
			)
		).toBeNull();
		expect(
			crewRejoin(
				CREW_A,
				[crewServer([CREW_A], { syncedAt: new Date(NOW - 120_000) })],
				entriesOf,
				NOW
			)
		).toBeNull();
		expect(
			crewRejoin(
				CREW_A,
				[crewServer([CREW_A], { connectAddress: null })],
				entriesOf,
				NOW
			)
		).toBeNull();
	});
});
