import { describe, expect, test } from "bun:test";
import type { PlaylistEntry, PlaylistId } from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import {
	planPlaylist,
	SEAT_FRESH_MS,
	type StoredQueueTicket,
} from "./matchmaking";
import { canHold, walkInMoves } from "./server-pool";

// Example data only: the servers, mercs and missions below do not exist.
// The pool's decision: which free server a queue gets, and which servers
// are never handed a new type.

const NOW = Date.parse("2026-12-14T12:00:00.000Z");

function entry(playlistId: PlaylistId, mapId: string): PlaylistEntry {
	const expedition = playlistId !== "missions";
	return {
		aotRouteId: null,
		aotSide: null,
		contractId: null,
		difficulty: "advanced",
		id: `${playlistId}:${mapId}_advanced.pop`,
		mapId,
		mapLabel: mapId,
		mode: expedition ? "expedition" : "rift",
		objective: "none",
		popfile: `${mapId}_advanced.pop`,
		startWave: 1,
		subtitle: "",
		title: mapId,
		waves: 6,
		workshopId: null,
	};
}

const ENTRIES: Record<string, PlaylistEntry[]> = {
	gauntlet: [entry("gauntlet", "mvm_bigrock")],
	missions: [entry("missions", "mvm_decoy")],
};

/** A server that knows the pool: it says its slots and that it can run AOT. */
function server(
	serverId: string,
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return {
		aotReady: true,
		connectAddress: "203.0.113.7:27015",
		label: serverId,
		map: "ctf_2fort",
		maxPlayers: 6,
		missionId: "",
		mode: "aot",
		players: 0,
		playlistId: null,
		sequence: 1,
		serverId,
		serverType: "aot",
		slots: 64,
		status: "live",
		syncedAt: new Date(NOW),
		...fields,
	};
}

function ticket(place: number, playlistId: PlaylistId): StoredQueueTicket {
	return {
		_id: `7656119800000010${place}`,
		displayName: `Example Merc ${place}`,
		expiresAt: new Date(NOW + 300_000),
		joinedAt: new Date(NOW - 60_000 + place * 1000),
		playlistId,
		seenAt: new Date(NOW),
		userId: `user-${place}`,
	};
}

/** One pass of the queue over two playlists, as queue-view.ts runs it. */
function pass(
	heartbeats: StoredServerHeartbeat[],
	tickets: StoredQueueTicket[],
	playlists: PlaylistId[] = ["missions", "gauntlet"]
) {
	const taken = new Set<string>();
	const plans = new Map<PlaylistId, ReturnType<typeof planPlaylist>>();
	for (const playlistId of playlists) {
		const plan = planPlaylist(
			playlistId,
			{
				heartbeats,
				held: [],
				tickets: tickets.filter((item) => item.playlistId === playlistId),
			},
			NOW,
			{ entries: ENTRIES[playlistId] ?? [], orders: [], taken, teamSize: 6 }
		);
		for (const seat of plan.seats.values()) {
			if (seat.order) {
				taken.add(seat.serverId);
			}
		}
		plans.set(playlistId, plan);
	}
	return plans;
}

describe("the pool's decision", () => {
	test("two queues and one free server: the first queue gets it, the other waits", () => {
		const plans = pass(
			[server("pool-01")],
			[ticket(1, "missions"), ticket(2, "gauntlet")]
		);
		const missions = plans.get("missions");
		const gauntlet = plans.get("gauntlet");
		expect(missions?.seats.get(ticket(1, "missions")._id)).toMatchObject({
			serverId: "pool-01",
		});
		// Handed to one queue only: the other is not seated on it.
		expect(gauntlet?.seats.size).toBe(0);
		expect(gauntlet?.unseated.map((item) => item._id)).toEqual([
			ticket(2, "gauntlet")._id,
		]);
	});

	test("two queues and two free servers: each queue gets one", () => {
		const plans = pass(
			[server("pool-01"), server("pool-02")],
			[ticket(1, "missions"), ticket(2, "gauntlet")]
		);
		const first = plans.get("missions")?.seats.get(ticket(1, "missions")._id);
		const second = plans.get("gauntlet")?.seats.get(ticket(2, "gauntlet")._id);
		expect(first?.serverId).toBeDefined();
		expect(second?.serverId).toBeDefined();
		expect(first?.serverId).not.toBe(second?.serverId);
	});

	test("a server mid-match is never taken, by the queue or the walk-in rule", () => {
		const busy = [
			server("players-01", { players: 3 }),
			// Everyone dropped mid-wave: the plugin holds their seats. The run
			// flag alone means nothing, since an empty server reports it too.
			server("run-01", {
				crewHeld: ["76561198000000202"],
				crewHeldUntil: new Date(NOW + 60_000),
				runInProgress: true,
			}),
			server("crew-01", {
				crewHeld: ["76561198000000201"],
				crewHeldUntil: new Date(NOW + 60_000),
			}),
		];
		const plans = pass(busy, [ticket(1, "missions")], ["missions"]);
		expect(plans.get("missions")?.seats.size).toBe(0);
		// Nothing covers Expeditions, and still none of them moves there.
		expect(
			walkInMoves({ heartbeats: busy, heldServers: new Set(), orders: [] }, NOW)
				.size
		).toBe(0);
	});

	test("a server that cannot run a type is skipped", () => {
		// Too few slots for Missions (34 with Big Squad's robots and spares).
		const small = server("small-01", { slots: 32 });
		expect(canHold(small, "missions")).toBe(false);
		const plans = pass([small], [ticket(1, "missions")], ["missions"]);
		expect(plans.get("missions")?.seats.size).toBe(0);
		// No AOT build or AOT map: never moved to AOT.
		const noAot = server("noaot-01", {
			aotReady: false,
			map: "mvm_decoy",
			mode: "rift",
			playlistId: "missions",
			serverType: null,
		});
		const covered = server("exp-01", {
			map: "mvm_bigrock",
			mode: "expedition",
			playlistId: "expeditions",
			serverType: null,
		});
		const state = { heldServers: new Set<string>(), orders: [] };
		expect(
			walkInMoves({ ...state, heartbeats: [noAot, covered] }, NOW).size
		).toBe(0);
		// With the build and a map it is.
		expect([
			...walkInMoves(
				{ ...state, heartbeats: [{ ...noAot, aotReady: true }, covered] },
				NOW
			),
		]).toEqual([["noaot-01", "aot"]]);
	});

	test("a stale heartbeat is never handed anything", () => {
		const stale = server("stale-01", {
			syncedAt: new Date(NOW - SEAT_FRESH_MS - 1000),
		});
		const plans = pass([stale], [ticket(1, "missions")], ["missions"]);
		expect(plans.get("missions")?.seats.size).toBe(0);
		expect(plans.get("missions")?.servers).toBe(0);
		const freshMissions = server("missions-01", {
			map: "mvm_decoy",
			mode: "rift",
			playlistId: "missions",
			serverType: null,
		});
		// The stale AOT server does not cover AOT, and it is not moved either.
		expect([
			...walkInMoves(
				{
					heartbeats: [stale, freshMissions],
					heldServers: new Set(),
					orders: [],
				},
				NOW
			),
		]).toEqual([["missions-01", "expeditions"]]);
	});

	test("an admin's sm_renown_mode keeps an empty server where it is (#151)", () => {
		const raid = server("raid-01", {
			map: "mvm_bigrock",
			mode: "expedition",
			playlistId: "raid",
			serverType: null,
		});
		const state = { heldServers: new Set<string>(), orders: [] };
		// Not held: the empty Raid server is moved to a walk-in type.
		expect(walkInMoves({ ...state, heartbeats: [raid] }, NOW).has("raid-01")).toBe(
			true
		);
		// Held, by its heartbeat or by its own ask before the next heartbeat.
		expect(
			walkInMoves({ ...state, heartbeats: [{ ...raid, adminHeld: true }] }, NOW)
				.size
		).toBe(0);
		expect(
			walkInMoves({ ...state, heartbeats: [raid] }, NOW, {
				held: true,
				serverId: "raid-01",
				type: "raid",
			}).size
		).toBe(0);
		// A queued party still gets a held server.
		const held = server("missions-01", {
			adminHeld: true,
			map: "mvm_decoy",
			mode: "rift",
			playlistId: "missions",
			serverType: null,
		});
		const plans = pass([held], [ticket(1, "missions")], ["missions"]);
		expect(plans.get("missions")?.seats.size).toBe(1);
	});

	test("servers as they run today (older plugin) are never moved unasked", () => {
		// No slots and no AOT word: Missions and Expeditions on playlists,
		// AOT off the pool. Nothing moves; the AOT server keeps AOT covered.
		const today = [
			server("missions-01", {
				aotReady: undefined,
				map: "mvm_decoy",
				mode: "rift",
				playlistId: "missions",
				serverType: undefined,
				slots: undefined,
			}),
			server("aot-01", {
				aotReady: undefined,
				serverType: undefined,
				slots: undefined,
			}),
		];
		expect(
			walkInMoves(
				{ heartbeats: today, heldServers: new Set(), orders: [] },
				NOW
			).size
		).toBe(0);
	});
});
