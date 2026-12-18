import { describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import {
	MATCH_HOLD_MS,
	planPlaylist,
	publicPartyQueue,
	publicTicket,
	type StoredQueueTicket,
	type StoredServerOrder,
	serverEntry,
	ticketPlaylists,
} from "./matchmaking";

// Example data only: the servers, mercs and missions below do not exist.

const NOW = Date.parse("2026-11-28T12:00:00.000Z");
const IDLE_FLEET = { etaSeconds: null, state: "idle" } as const;

function entry(popfile: string, mapId: string): PlaylistEntry {
	return {
		aotRouteId: null,
		aotSide: null,
		contractId: null,
		difficulty: "advanced",
		id: `missions:${popfile}`,
		mapId,
		mapLabel: mapId,
		mode: "rift",
		objective: "none",
		popfile,
		startWave: 1,
		subtitle: "",
		title: popfile,
		waves: 6,
		workshopId: null,
	};
}

const DECOY = entry("mvm_decoy_advanced.pop", "mvm_decoy");
const DECOY_2 = entry("mvm_decoy_advanced2.pop", "mvm_decoy");
const MANNWORKS = entry("mvm_mannworks_advanced.pop", "mvm_mannworks");
const COALTOWN = entry("mvm_coaltown_advanced.pop", "mvm_coaltown");
const ENTRIES = [DECOY, DECOY_2, MANNWORKS, COALTOWN];

function server(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_mannworks",
		maxPlayers: 6,
		missionId: "mvm_mannworks_advanced-pop",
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

function order(fields: Partial<StoredServerOrder> = {}): StoredServerOrder {
	return {
		_id: "missions-01",
		createdAt: new Date(NOW - 10_000),
		entryId: DECOY.id,
		expiresAt: new Date(NOW + 3_600_000),
		fulfilledAt: null,
		partyId: "party-a",
		playlistId: "missions",
		wanted: [DECOY.id],
		...fields,
	};
}

function plan(
	heartbeats: StoredServerHeartbeat[],
	tickets: StoredQueueTicket[],
	extra: {
		blocked?: string[];
		held?: StoredQueueTicket[];
		orders?: StoredServerOrder[];
		skip?: string[];
	} = {}
) {
	return planPlaylist(
		"missions",
		{ heartbeats, held: extra.held ?? [], tickets },
		NOW,
		{
			blocked: new Set(extra.blocked ?? []),
			entries: ENTRIES,
			orders: extra.orders ?? [],
			skip: new Set(extra.skip ?? []),
		}
	);
}

describe("parties in the queue", () => {
	test("a party is seated on one server, or not at all", () => {
		const party = [1, 2, 3].map((place) =>
			ticket(place, { partyId: "party-a" })
		);
		const fits = plan(
			[
				server({ players: 4, serverId: "missions-01" }),
				server({ players: 2, serverId: "missions-02" }),
			],
			party
		);
		// The busier server has two slots only, so all three go to the other.
		expect([...fits.seats.values()].map((seat) => seat.serverId)).toEqual([
			"missions-02",
			"missions-02",
			"missions-02",
		]);

		const tooBig = plan([server({ players: 4 })], party);
		expect(tooBig.seats.size).toBe(0);
		expect(tooBig.unseated).toHaveLength(3);
	});

	test("a party that does not fit does not hold up the player behind it", () => {
		const result = plan(
			[server({ players: 5 })],
			[
				ticket(1, { partyId: "party-a" }),
				ticket(2, { partyId: "party-a" }),
				ticket(3),
			]
		);
		expect([...result.seats.keys()]).toEqual([ticket(3)._id]);
		expect(result.unseated.map((waiting) => waiting._id)).toEqual([
			ticket(1)._id,
			ticket(2)._id,
		]);
	});

	test("a party stays on the server it already holds slots on", () => {
		const there = ticket(1, {
			match: {
				connectAddress: "203.0.113.6:27015",
				expiresAt: new Date(NOW + 60_000),
				label: "Example Missions 2",
				playersAtHold: 1,
				serverId: "missions-02",
			},
			partyId: "party-a",
		});
		const result = plan(
			[
				server({ players: 4, serverId: "missions-01" }),
				server({ players: 1, serverId: "missions-02" }),
			],
			[ticket(2, { partyId: "party-a" })],
			{ held: [there] }
		);
		expect(result.seats.get(ticket(2)._id)?.serverId).toBe("missions-02");
	});
});

describe("a queue for chosen missions", () => {
	test("takes a server that runs one of them and passes over the others", () => {
		const result = plan(
			[
				server({ players: 3, serverId: "missions-01" }),
				server({
					map: "mvm_coaltown",
					missionId: "mvm_coaltown_advanced-pop",
					players: 1,
					serverId: "missions-02",
				}),
			],
			[ticket(1, { entryIds: [COALTOWN.id, DECOY.id] })]
		);
		expect(result.seats.get(ticket(1)._id)).toMatchObject({
			entryId: COALTOWN.id,
			order: null,
			preparing: false,
			serverId: "missions-02",
		});
	});

	test("waits when every server with players runs another mission", () => {
		const result = plan(
			[server({ players: 3 })],
			[ticket(1, { entryIds: [DECOY.id] })]
		);
		expect(result.seats.size).toBe(0);
		expect(result.unseated).toHaveLength(1);
	});

	test("orders its first mission from an empty server and holds the slot", () => {
		const result = plan(
			[server({ players: 0 })],
			[
				ticket(1, { entryIds: [DECOY.id, COALTOWN.id], partyId: "party-a" }),
				ticket(2, { entryIds: [DECOY.id, COALTOWN.id], partyId: "party-a" }),
			]
		);
		expect(result.seats.get(ticket(1)._id)).toEqual({
			connectAddress: "203.0.113.5:27015",
			entryId: DECOY.id,
			inProgress: null,
			label: "Example Missions",
			location: null,
			order: [DECOY.id, COALTOWN.id],
			pingUrl: null,
			players: 0,
			preparing: true,
			serverId: "missions-01",
		});
		expect(result.seats.get(ticket(2)._id)?.preparing).toBe(true);
	});

	test("an ordered server takes players for that mission only", () => {
		const waiting = order();
		const sameMission = plan(
			[server()],
			[ticket(3, { entryIds: [DECOY.id] })],
			{ orders: [waiting] }
		);
		expect(sameMission.seats.get(ticket(3)._id)).toMatchObject({
			entryId: DECOY.id,
			order: null,
			preparing: true,
		});

		const otherMission = plan(
			[server()],
			[ticket(3, { entryIds: [COALTOWN.id] })],
			{ orders: [waiting] }
		);
		expect(otherMission.seats.size).toBe(0);
	});

	test("a second party cannot order another mission from a promised server", () => {
		const result = plan(
			[server()],
			[
				ticket(1, { entryIds: [DECOY.id], partyId: "party-a" }),
				ticket(2, { entryIds: [COALTOWN.id], partyId: "party-b" }),
			]
		);
		expect([...result.seats.keys()]).toEqual([ticket(1)._id]);
		expect(result.unseated.map((waiting) => waiting._id)).toEqual([
			ticket(2)._id,
		]);
	});

	test("does not order a mission the server failed to load", () => {
		const result = plan(
			[server()],
			[ticket(1, { entryIds: [DECOY.id, COALTOWN.id] })],
			{ blocked: [`missions-01:${DECOY.id}`] }
		);
		expect(result.seats.get(ticket(1)._id)).toMatchObject({
			entryId: COALTOWN.id,
			order: [COALTOWN.id],
		});
		const none = plan([server()], [ticket(1, { entryIds: [DECOY.id] })], {
			blocked: [`missions-01:${DECOY.id}`],
		});
		expect(none.seats.size).toBe(0);
	});

	test("trusts a finished order until the server's next report", () => {
		// The report is from before the map change and still names Mannworks.
		const result = plan(
			[server({ syncedAt: new Date(NOW - 20_000) })],
			[ticket(1, { entryIds: [DECOY.id] })],
			{ orders: [order({ fulfilledAt: new Date(NOW - 5000) })] }
		);
		expect(result.seats.get(ticket(1)._id)).toMatchObject({
			entryId: DECOY.id,
			preparing: false,
		});
	});

	test("missions that left the schedule count as any mission", () => {
		const result = plan(
			[server({ players: 2 })],
			[ticket(1, { entryIds: ["missions:mvm_gone.pop"] })]
		);
		expect(result.seats.get(ticket(1)._id)?.serverId).toBe("missions-01");
	});

	test("a ticket seated on another playlist is left out", () => {
		const both = ticket(1, { playlistIds: ["missions", "elite"] });
		expect(ticketPlaylists(both)).toEqual(["missions", "elite"]);
		expect(ticketPlaylists(ticket(2))).toEqual(["missions"]);
		const result = plan([server({ players: 2 })], [both], {
			skip: [both._id],
		});
		expect(result.seats.size).toBe(0);
		expect(result.waiting).toHaveLength(0);
	});
});

describe("serverEntry", () => {
	test("reads the mission from the popfile name a server reports", () => {
		expect(
			serverEntry(
				{ map: "mvm_decoy", missionId: "mvm_decoy_advanced2-pop" },
				ENTRIES
			)
		).toBe(DECOY_2);
	});

	test("falls back to the map when the schedule has one mission there", () => {
		expect(serverEntry({ map: "mvm_coaltown", missionId: "" }, ENTRIES)).toBe(
			COALTOWN
		);
		// Two missions share Decoy, so the map alone does not say which.
		expect(
			serverEntry({ map: "mvm_decoy", missionId: "" }, ENTRIES)
		).toBeUndefined();
		expect(
			serverEntry({ map: "mvm_bigrock", missionId: "custom" }, ENTRIES)
		).toBeUndefined();
	});

	test("off MvM only the mission AOT loaded counts, never the map (#157)", () => {
		const teufort = { ...entry("ctf_2fort_aot1.pop", "ctf_2fort"), id: "aot1" };
		// The Attack on Teufort plugin failed: the server names no mission.
		expect(
			serverEntry({ map: "ctf_2fort", missionId: "" }, [teufort])
		).toBeUndefined();
		expect(
			serverEntry({ map: "ctf_2fort", missionId: "ctf_2fort_aot1-pop" }, [
				teufort,
			])
		).toBe(teufort);
	});
});

describe("what a party sees", () => {
	const planned = (result: ReturnType<typeof plan>, state = "idle") =>
		new Map([
			[
				"missions" as const,
				{
					fleet: {
						etaSeconds: state === "starting" ? 120 : null,
						state: state as "idle" | "starting",
					},
					plan: result,
				},
			],
		]);

	test("a slot on a server that loads the mission has no address yet", () => {
		const mine = ticket(1, { entryIds: [DECOY.id] });
		const result = plan([server()], [mine]);
		const queue = publicPartyQueue(mine, planned(result), NOW);
		expect(queue).toMatchObject({
			entryIds: [DECOY.id],
			match: {
				connectAddress: null,
				entryId: DECOY.id,
				serverId: "missions-01",
			},
			position: 0,
			stage: "preparing",
		});
		// The playlist queue of the older portal shows it as a server start.
		expect(publicTicket(mine, result, IDLE_FLEET, NOW)).toMatchObject({
			match: null,
			position: 0,
			stage: "starting",
		});
	});

	test("a held slot is ready once the mission is up", () => {
		const base = {
			connectAddress: "203.0.113.5:27015",
			entryId: DECOY.id,
			expiresAt: new Date(NOW + MATCH_HOLD_MS),
			label: "Example Missions",
			serverId: "missions-01",
		};
		const empty = plan([], []);
		const loading = ticket(1, {
			match: { ...base, preparingSince: new Date(NOW - 10_000) },
		});
		expect(publicPartyQueue(loading, planned(empty), NOW)).toMatchObject({
			etaSeconds: 35,
			match: { connectAddress: null },
			stage: "preparing",
		});
		const up = ticket(1, { match: { ...base, preparingSince: null } });
		expect(publicPartyQueue(up, planned(empty), NOW)).toMatchObject({
			etaSeconds: null,
			match: { connectAddress: "203.0.113.5:27015", entryId: DECOY.id },
			stage: "ready",
		});
	});

	test("the place in line counts parties, not players", () => {
		const first = [1, 2, 3].map((place) =>
			ticket(place, { partyId: "party-a" })
		);
		const second = ticket(4, { partyId: "party-b" });
		const result = plan([], [...first, second]);
		expect(publicPartyQueue(second, planned(result), NOW)).toMatchObject({
			match: null,
			position: 2,
			stage: "searching",
		});
		expect(
			publicPartyQueue(second, planned(result, "starting"), NOW)
		).toMatchObject({ etaSeconds: 120, stage: "starting" });
	});
});

describe("a server off every playlist", () => {
	// An AOT server on its own map (renown_playlist ""): the queue never
	// seats anyone there, since it does not run the playlist's missions.
	const aot = (fields: Partial<StoredServerHeartbeat> = {}) =>
		server({
			connectAddress: "203.0.113.7:27017",
			label: "Example AOT",
			map: "ctf_2fort",
			maxPlayers: 10,
			missionId: "example_aot_route",
			playlistId: undefined,
			serverId: "aot-01",
			...fields,
		});

	test("is never ordered to load a mission: the party goes to a server that can", () => {
		const result = plan(
			[aot(), server()],
			[ticket(1, { entryIds: [DECOY.id] })]
		);
		expect(result.seats.get(ticket(1)._id)).toMatchObject({
			entryId: DECOY.id,
			order: [DECOY.id],
			serverId: "missions-01",
		});
	});

	test("does not seat a party for a mission it does not run", () => {
		const result = plan([aot()], [ticket(1, { entryIds: [DECOY.id] })]);
		expect(result.seats.size).toBe(0);
		expect(result.unseated.map((waiting) => waiting._id)).toEqual([
			ticket(1)._id,
		]);
	});

	test("an order it was given is not taken for its mission", () => {
		const result = plan([aot()], [ticket(1, { entryIds: [DECOY.id] })], {
			orders: [order({ _id: "aot-01" })],
		});
		expect(result.seats.size).toBe(0);
	});

	test("does not take a party that wants any mission either", () => {
		const result = plan([aot()], [ticket(1)]);
		expect(result.seats.size).toBe(0);
		expect(result.unseated.map((waiting) => waiting._id)).toEqual([
			ticket(1)._id,
		]);
	});

	test("is passed over for a Missions server, even with players on it", () => {
		const result = plan([aot({ players: 4 }), server()], [ticket(1)]);
		expect(result.seats.get(ticket(1)._id)).toMatchObject({
			serverId: "missions-01",
		});
	});
});
