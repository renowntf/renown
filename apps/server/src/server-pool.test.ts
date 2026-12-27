import { describe, expect, test } from "bun:test";
import {
	SERVER_SLOTS,
	SERVER_TYPES,
	serverTypeById,
	WALK_IN_SERVER_TYPES,
} from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import type { StoredServerOrder } from "./matchmaking";
import {
	canHold,
	liveServerType,
	type PoolState,
	serverTypeOf,
	servingType,
	walkInMoves,
} from "./server-pool";

// Example data only: the servers below do not exist. Every server can run
// every type; the walk-in rule keeps a server on each walk-in type while
// servers are spare.

const NOW = Date.parse("2026-12-14T12:00:00.000Z");

function server(
	serverId: string,
	type: string,
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	const aot = type === "aot";
	return {
		aotReady: true,
		connectAddress: "203.0.113.7:27015",
		label: serverId,
		map: aot ? "ctf_2fort" : "mvm_decoy",
		maxPlayers: 6,
		missionId: "",
		mode: aot ? "aot" : "rift",
		players: 0,
		playlistId: aot ? null : (type as StoredServerHeartbeat["playlistId"]),
		sequence: 1,
		serverId,
		serverType: aot ? "aot" : null,
		slots: SERVER_SLOTS,
		status: "live",
		syncedAt: new Date(NOW),
		...fields,
	};
}

function pool(
	heartbeats: StoredServerHeartbeat[],
	extra: Partial<PoolState> = {}
): PoolState {
	return { heartbeats, heldServers: new Set(), orders: [], ...extra };
}

function order(serverId: string): StoredServerOrder {
	return {
		_id: serverId,
		createdAt: new Date(NOW - 10_000),
		entryId: "missions:mvm_decoy_advanced.pop",
		expiresAt: new Date(NOW + 3_600_000),
		fulfilledAt: null,
		playlistId: "missions",
		wanted: [],
	};
}

describe("server types", () => {
	test("the walk-in types are the drop-in playlists and AOT", () => {
		expect(WALK_IN_SERVER_TYPES).toEqual(["expeditions", "aot"]);
	});

	test("every type fits the slots every server launches with", () => {
		for (const type of SERVER_TYPES) {
			expect(type.slots).toBeLessThanOrEqual(SERVER_SLOTS);
		}
		expect(serverTypeById("missions").slots).toBe(34);
		// 32 mercs, 22 robots and 2 spare (#62).
		expect(serverTypeById("expeditions").slots).toBe(56);
		expect(serverTypeById("expeditions").seats).toBe(32);
		// Invasion is an AOT mission: the stock team of 6 and its robots.
		expect(serverTypeById("invasion").slots).toBe(30);
		expect(serverTypeById("aot").label).toBe("Attack on Teufort");
	});

	test("a server is on its playlist, on AOT when it says so, else off the pool", () => {
		expect(serverTypeOf(server("a", "gauntlet"))).toBe("gauntlet");
		expect(serverTypeOf(server("b", "aot"))).toBe("aot");
		expect(serverTypeOf(server("c", "aot", { serverType: null }))).toBeNull();
		expect(servingType(server("b", "aot"), order("b"))).toBe("missions");
	});

	test("the site counts a server as what it runs now, AOT included", () => {
		expect(liveServerType(server("a", "gauntlet"))).toBe("gauntlet");
		expect(liveServerType(server("b", "aot"))).toBe("aot");
		// An older plugin on AOT: no pool type, but its mode says AOT.
		expect(liveServerType(server("c", "aot", { serverType: null }))).toBe(
			"aot"
		);
		expect(
			liveServerType(
				server("d", "missions", { mode: "expedition", playlistId: null })
			)
		).toBe("expeditions");
		expect(liveServerType(server("e", "missions", { playlistId: null }))).toBe(
			"missions"
		);
	});

	test("a server off the pool on a map that is not MvM is AOT, not Missions", () => {
		// The AOT server before the pool: no playlist, the Missions mode, 2fort.
		const twoFort = server("f", "missions", {
			map: "ctf_2fort",
			playlistId: null,
		});
		expect(liveServerType(twoFort)).toBe("aot");
		// An unknown map says nothing.
		expect(
			liveServerType(server("g", "missions", { map: "", playlistId: null }))
		).toBe("missions");
		// What the pool runs wins over the map.
		expect(liveServerType(server("h", "gauntlet", { map: "ctf_2fort" }))).toBe(
			"gauntlet"
		);
		// It covers AOT, so no other server is moved there for walk-ins.
		const moves = walkInMoves(
			{
				heartbeats: [twoFort, server("i", "missions"), server("j", "missions")],
				heldServers: new Set(),
				orders: [],
			},
			NOW
		);
		expect([...moves.values()]).not.toContain("aot");
	});

	test("a server is never put on a type that needs more slots than it has", () => {
		expect(canHold(server("a", "missions", { slots: 32 }), "missions")).toBe(
			false
		);
		expect(canHold(server("a", "missions", { slots: 64 }), "expeditions")).toBe(
			true
		);
		expect(canHold(server("a", "missions", { slots: 40 }), "expeditions")).toBe(
			false
		);
		// A new playlist only goes to a server whose plugin names it.
		for (const type of ["civilian", "fort"] as const) {
			expect(canHold(server("a", "missions"), type)).toBe(false);
			expect(
				canHold(server("a", "missions", { playlists: "missions,raid" }), type)
			).toBe(false);
			expect(
				canHold(server("a", "missions", { playlists: `raid,${type}` }), type)
			).toBe(true);
		}
		// An older plugin does not say: as before, it may.
		expect(canHold(server("a", "missions", { slots: null }), "expeditions")).toBe(
			true
		);
	});
});

describe("walk-in coverage", () => {
	test("an empty server moves so every walk-in type has one", () => {
		const moves = walkInMoves(
			pool([
				server("missions-01", "missions"),
				server("gauntlet-01", "gauntlet"),
				server("aot-01", "aot"),
			]),
			NOW
		);
		expect([...moves]).toEqual([["gauntlet-01", "expeditions"]]);
	});

	test("a type with two servers gives one up first", () => {
		const moves = walkInMoves(
			pool([
				server("missions-01", "missions"),
				server("missions-02", "missions"),
				server("gauntlet-01", "gauntlet"),
			]),
			NOW
		);
		expect(moves.get("missions-01")).toBe("expeditions");
		expect(moves.get("gauntlet-01")).toBe("aot");
		expect(moves.has("missions-02")).toBe(false);
	});

	test("busy servers and servers promised to players never move", () => {
		const heartbeats = [
			server("players-01", "missions", { players: 2 }),
			server("run-01", "blitz", { players: 1, runInProgress: true }),
			server("crew-01", "elite", {
				crewHeld: ["76561198000000001"],
				crewHeldUntil: new Date(NOW + 60_000),
			}),
			server("held-01", "raid"),
			server("ordered-01", "escort"),
		];
		const moves = walkInMoves(
			pool(heartbeats, {
				heldServers: new Set(["held-01"]),
				orders: [order("ordered-01")],
			}),
			NOW
		);
		expect(moves.size).toBe(0);
	});

	test("an empty server whose plugin says a run is set up still moves", () => {
		// Every empty server reports runInProgress: the plugin sets a run up
		// as soon as a map loads.
		const moves = walkInMoves(
			pool([
				server("missions-01", "missions", { runInProgress: true }),
				server("missions-02", "missions", { runInProgress: true }),
			]),
			NOW
		);
		expect(moves.size).toBeGreaterThan(0);
	});

	test("the last server of a walk-in type stays", () => {
		const moves = walkInMoves(
			pool([server("expeditions-01", "expeditions")]),
			NOW
		);
		expect(moves.size).toBe(0);
		const two = walkInMoves(
			pool([
				server("expeditions-01", "expeditions"),
				server("expeditions-02", "expeditions"),
			]),
			NOW
		);
		expect([...two]).toEqual([["expeditions-01", "aot"]]);
	});

	test("a server without the slots for a walk-in type is not moved to it", () => {
		const moves = walkInMoves(
			pool([
				server("small-01", "missions", { slots: 32 }),
				server("aot-01", "aot"),
			]),
			NOW
		);
		expect(moves.size).toBe(0);
	});

	test("a stale report is left out, and the asking server's own word wins", () => {
		const stale = server("missions-01", "missions", {
			syncedAt: new Date(NOW - 120_000),
		});
		expect(walkInMoves(pool([stale]), NOW).size).toBe(0);
		// The server switched to Expeditions a moment ago; its heartbeat
		// still says Missions.
		const moves = walkInMoves(
			pool([server("missions-01", "missions"), server("aot-01", "aot")]),
			NOW,
			{ serverId: "missions-01", type: "expeditions" }
		);
		expect(moves.size).toBe(0);
	});

	test("every server works out the same moves", () => {
		const heartbeats = [
			server("missions-01", "missions"),
			server("gauntlet-01", "gauntlet"),
		];
		const first = walkInMoves(pool(heartbeats), NOW, {
			serverId: "missions-01",
			type: "missions",
		});
		const second = walkInMoves(pool([...heartbeats].reverse()), NOW, {
			serverId: "gauntlet-01",
			type: "gauntlet",
		});
		expect([...first].sort()).toEqual([...second].sort());
	});
});

describe("three servers: Missions, Expeditions and AOT", () => {
	test("each on its own type, nothing moves", () => {
		const moves = walkInMoves(
			pool([
				server("missions-01", "missions"),
				server("expeditions-01", "expeditions"),
				server("aot-01", "aot"),
			]),
			NOW
		);
		expect(moves.size).toBe(0);
	});

	test("the queue takes the AOT server; AOT waits until a server is free", () => {
		// Missions is full, so the queue ordered the empty AOT server to
		// Missions. Expeditions is the last of its walk-in type.
		const aot = server("aot-01", "aot");
		const heartbeats = [
			server("missions-01", "missions", { players: 6, runInProgress: true }),
			server("expeditions-01", "expeditions"),
			aot,
		];
		const switching = pool(heartbeats, { orders: [order("aot-01")] });
		expect(servingType(aot, order("aot-01"))).toBe("missions");
		expect(walkInMoves(switching, NOW).size).toBe(0);
		// The party plays on the old AOT server; the first Missions run ends
		// and that server empties: it goes to AOT.
		const later = pool([
			server("missions-01", "missions"),
			server("expeditions-01", "expeditions"),
			server("aot-01", "missions", { players: 4, runInProgress: true }),
		]);
		expect([...walkInMoves(later, NOW)]).toEqual([["missions-01", "aot"]]);
	});

	test("the Expeditions server taken for Missions comes back the same way", () => {
		const moves = walkInMoves(
			pool([
				server("missions-01", "missions"),
				server("expeditions-01", "missions", { players: 3 }),
				server("aot-01", "aot"),
			]),
			NOW,
			{ serverId: "missions-01", type: "missions" }
		);
		expect([...moves]).toEqual([["missions-01", "expeditions"]]);
	});

	test("an AOT server that says nothing of its type stays off the pool", () => {
		const older = server("aot-01", "aot", { serverType: null, slots: null });
		expect(serverTypeOf(older)).toBeNull();
		const moves = walkInMoves(
			pool([server("missions-01", "missions"), older]),
			NOW
		);
		// It still keeps AOT covered, so the one free server goes to
		// Expeditions, the walk-in type with no server.
		expect([...moves]).toEqual([["missions-01", "expeditions"]]);
	});
});
