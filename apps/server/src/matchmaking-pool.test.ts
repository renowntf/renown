import { describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import {
	planPlaylist,
	type StoredQueueTicket,
	type StoredServerOrder,
} from "./matchmaking";
import { servingType } from "./server-pool";

// Example data only: the servers, mercs and missions below do not exist.
// The servers form one pool: an empty server of another playlist can be
// taken over for the playlist players queue for.

const NOW = Date.parse("2026-11-28T12:00:00.000Z");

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
const COALTOWN = entry("mvm_coaltown_advanced.pop", "mvm_coaltown");
const ENTRIES = [DECOY, COALTOWN];

function expedition(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return {
		connectAddress: "203.0.113.7:27015",
		label: "Example Expeditions",
		map: "mvm_bigrock",
		maxPlayers: 6,
		missionId: "",
		mode: "expedition",
		players: 0,
		playlistId: "expeditions",
		sequence: 1,
		serverId: "expeditions-01",
		status: "live",
		syncedAt: new Date(NOW),
		...fields,
	};
}

function missions(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return expedition({
		label: "Example Missions",
		map: "mvm_decoy",
		missionId: "mvm_decoy_advanced-pop",
		mode: "rift",
		playlistId: "missions",
		serverId: "missions-01",
		...fields,
	});
}

function ticket(
	place: number,
	fields: Partial<StoredQueueTicket> = {}
): StoredQueueTicket {
	return {
		_id: `7656119800000000${place}`,
		displayName: `Example Merc ${place}`,
		expiresAt: new Date(NOW + 300_000),
		joinedAt: new Date(NOW - 60_000 + place * 1000),
		playlistId: "missions",
		seenAt: new Date(NOW),
		userId: `user-${place}`,
		...fields,
	};
}

function order(fields: Partial<StoredServerOrder> = {}): StoredServerOrder {
	return {
		_id: "expeditions-01",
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
	extra: { orders?: StoredServerOrder[]; taken?: string[] } = {}
) {
	return planPlaylist("missions", { heartbeats, held: [], tickets }, NOW, {
		entries: ENTRIES,
		orders: extra.orders ?? [],
		taken: new Set(extra.taken ?? []),
	});
}

describe("one pool of servers", () => {
	test("an empty server of another playlist is taken over and loads a mission", () => {
		const result = plan([expedition()], [ticket(1)]);
		expect(result.servers).toBe(1);
		expect(result.seats.get(ticket(1)._id)).toMatchObject({
			entryId: DECOY.id,
			order: [DECOY.id],
			preparing: true,
			serverId: "expeditions-01",
		});
	});

	test("a party's own missions are ordered from the server it takes over", () => {
		const result = plan(
			[expedition()],
			[ticket(1, { entryIds: [COALTOWN.id, DECOY.id] })]
		);
		expect(result.seats.get(ticket(1)._id)?.order).toEqual([
			COALTOWN.id,
			DECOY.id,
		]);
	});

	test("the playlist's own empty server comes first", () => {
		const result = plan([expedition(), missions()], [ticket(1)]);
		expect(result.seats.get(ticket(1)._id)?.serverId).toBe("missions-01");
	});

	test("a server with players, an order, or taken in this pass is left alone", () => {
		const busy = plan([expedition({ players: 2 })], [ticket(1)]);
		expect(busy.seats.size).toBe(0);
		expect(busy.servers).toBe(0);
		const ordered = plan([expedition()], [ticket(1)], {
			orders: [order({ playlistId: "blitz" })],
		});
		expect(ordered.seats.size).toBe(0);
		const taken = plan([expedition()], [ticket(1)], {
			taken: ["expeditions-01"],
		});
		expect(taken.seats.size).toBe(0);
	});

	test("a server of the playlist taken over in this pass seats nobody here", () => {
		const result = plan([missions()], [ticket(1)], { taken: ["missions-01"] });
		expect(result.seats.size).toBe(0);
		expect(result.servers).toBe(0);
		expect(result.openSlots).toBe(0);
		// It is still one to wait for: it comes back when its run is over.
		expect(result.pool).toBe(1);
	});

	test("an empty server whose plugin says a run is set up is still taken over", () => {
		// The plugin sets a run up as soon as a map loads, so every empty
		// server reports runInProgress with wave 1 (seen live, 14 Dec 2026).
		const idle = expedition({ runInProgress: true, wave: 1, waves: 0 });
		const result = plan([idle], [ticket(1)]);
		expect(result.servers).toBe(1);
		expect(result.seats.get(ticket(1)._id)?.serverId).toBe("expeditions-01");
	});

	test("a server with mercs mid-run is never taken over", () => {
		const result = plan(
			[expedition({ players: 3, runInProgress: true, wave: 4, waves: 6 })],
			[ticket(1)]
		);
		expect(result.seats.size).toBe(0);
		expect(result.servers).toBe(0);
	});

	test("a busy server of the pool is one a merc can wait for", () => {
		// Every server is mid-run: nothing takes the playlist now, but the
		// first server that empties does, so the queue stays open (#4).
		const busy = expedition({
			players: 3,
			runInProgress: true,
			wave: 4,
			waves: 6,
		});
		const result = plan([busy, missions({ players: 6 })], [ticket(1)]);
		expect(result.servers).toBe(1);
		expect(result.pool).toBe(2);
		const away = plan([busy], [ticket(1)]);
		expect(away.servers).toBe(0);
		expect(away.pool).toBe(1);
	});

	test("a server that could never take the playlist is not one to wait for", () => {
		const small = plan([expedition({ players: 2, slots: 24 })], [ticket(1)]);
		expect(small.pool).toBe(0);
		const offPool = plan(
			[expedition({ playlistId: null, players: 2, serverId: "aot-01" })],
			[ticket(1)]
		);
		expect(offPool.pool).toBe(0);
		const stale = plan(
			[expedition({ players: 2, syncedAt: new Date(NOW - 3_600_000) })],
			[ticket(1)]
		);
		expect(stale.pool).toBe(0);
	});

	test("an empty server of the playlist is not mid-run for a merc who skips runs in progress", () => {
		const result = plan(
			[missions({ runInProgress: true, wave: 1, waves: 0 })],
			[ticket(1, { joinInProgress: false })]
		);
		expect(result.seats.get(ticket(1)._id)?.serverId).toBe("missions-01");
	});

	test("an AOT server off every playlist is never taken over", () => {
		const result = plan(
			[expedition({ playlistId: null, serverId: "aot-01" })],
			[ticket(1)]
		);
		expect(result.seats.size).toBe(0);
		expect(result.servers).toBe(0);
	});

	test("an AOT server that takes orders is taken over like any other", () => {
		const result = plan(
			[
				expedition({
					map: "ctf_2fort",
					mode: "aot",
					playlistId: null,
					serverId: "aot-01",
					serverType: "aot",
				}),
			],
			[ticket(1)]
		);
		expect(result.seats.get(ticket(1)._id)).toMatchObject({
			order: [DECOY.id],
			serverId: "aot-01",
		});
	});

	test("a server without the slots the playlist needs is never taken over", () => {
		const small = plan([expedition({ slots: 24 })], [ticket(1)]);
		expect(small.seats.size).toBe(0);
		expect(small.servers).toBe(0);
		const big = plan([expedition({ slots: 64 })], [ticket(1)]);
		expect(big.seats.get(ticket(1)._id)?.serverId).toBe("expeditions-01");
	});

	test("a server taken over seats the team of the new playlist", () => {
		// It reports Gauntlet's team of 6; Big Squad Missions seats 10.
		const tickets = Array.from({ length: 8 }, (_, index) => ticket(index + 1));
		const result = planPlaylist(
			"missions",
			{
				heartbeats: [expedition({ playlistId: "gauntlet", slots: 64 })],
				held: [],
				tickets,
			},
			NOW,
			{ entries: ENTRIES, orders: [], teamSize: 10 }
		);
		expect(result.seats.size).toBe(8);
		expect(result.openSlots).toBe(10);
	});

	test("a server that switches counts on its new playlist, not its old one", () => {
		const moving = order();
		const here = plan([expedition()], [], { orders: [moving] });
		expect(here.servers).toBe(1);
		const there = planPlaylist(
			"expeditions",
			{ heartbeats: [expedition()], held: [], tickets: [] },
			NOW,
			{ orders: [moving] }
		);
		expect(there.servers).toBe(0);
		expect(servingType(expedition(), moving)).toBe("missions");
		expect(
			servingType(expedition(), { ...moving, fulfilledAt: new Date(NOW) })
		).toBe("expeditions");
	});
});
