import { describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import type { StoredServerHeartbeat } from "./domain";
import {
	planPlaylist,
	publicPartyQueue,
	type StoredQueueTicket,
} from "./matchmaking";

// Short-handed runs (game-data short-handed.ts): seats a merc left mid-run go
// to the queue first, and a ticket can stay out of runs in progress. Example
// servers and mercs only.

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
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

/** A server mid-run that lost a merc: one RED seat is open. */
function shortServer(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return server({
		connectAddress: "203.0.113.9:27015",
		openRedSlots: 1,
		players: 5,
		runInProgress: true,
		serverId: "missions-short",
		wave: 3,
		waves: 7,
		...fields,
	});
}

function ticket(
	order: number,
	fields: Partial<StoredQueueTicket> = {}
): StoredQueueTicket {
	return {
		_id: `7656119800000010${order}`,
		displayName: `Example Merc ${order}`,
		expiresAt: new Date(NOW + 300_000),
		joinedAt: new Date(NOW - 60_000 + order * 1000),
		playlistId: "missions",
		seenAt: new Date(NOW),
		userId: `user-${order}`,
		...fields,
	};
}

function seatOf(
	heartbeats: StoredServerHeartbeat[],
	tickets: StoredQueueTicket[],
	held: StoredQueueTicket[] = []
) {
	return planPlaylist("missions", { heartbeats, held, tickets }, NOW);
}

describe("backfill: open seats in runs in progress", () => {
	test("a short-handed run's seat is offered before a fuller server between runs", () => {
		const plan = seatOf(
			[
				server({ maxPlayers: 10, players: 6, serverId: "missions-busy" }),
				shortServer({ players: 4, maxPlayers: 6, openRedSlots: 1 }),
			],
			[ticket(1)]
		);
		const seat = plan.seats.get(ticket(1)._id);
		expect(seat?.serverId).toBe("missions-short");
		expect(seat?.inProgress).toEqual({ wave: 3, waves: 7 });
	});

	test("the match ready answer says the seat is mid-run", () => {
		const plan = seatOf([shortServer()], [ticket(1)]);
		const queue = publicPartyQueue(
			ticket(1),
			new Map([["missions", { fleet: IDLE_FLEET, plan }]]),
			NOW
		);
		expect(queue.stage).toBe("ready");
		expect(queue.match?.inProgress).toEqual({ wave: 3, waves: 7 });
	});

	test("a held slot keeps saying it is mid-run", () => {
		const waiting = ticket(1, {
			match: {
				connectAddress: "203.0.113.9:27015",
				expiresAt: new Date(NOW + 60_000),
				inProgress: { wave: 4, waves: 7 },
				label: "Example Missions",
				serverId: "missions-short",
			},
		});
		const plan = seatOf([shortServer()], [], [waiting]);
		const queue = publicPartyQueue(
			waiting,
			new Map([["missions", { fleet: IDLE_FLEET, plan }]]),
			NOW
		);
		expect(queue.match?.inProgress).toEqual({ wave: 4, waves: 7 });
	});

	test("joinInProgress false skips servers mid-run", () => {
		const off = ticket(1, { joinInProgress: false });
		expect(seatOf([shortServer()], [off]).seats.size).toBe(0);
		const plan = seatOf(
			[shortServer(), server({ players: 2, serverId: "missions-fresh" })],
			[off]
		);
		expect(plan.seats.get(off._id)?.serverId).toBe("missions-fresh");
		expect(plan.seats.get(off._id)?.inProgress).toBeNull();
	});

	test("one merc who turned it off keeps the whole party off runs in progress", () => {
		const party = [
			ticket(1, { partyId: "party-a" }),
			ticket(2, { joinInProgress: false, partyId: "party-a" }),
		];
		const plan = seatOf([shortServer({ openRedSlots: 2, players: 4 })], party);
		expect(plan.seats.size).toBe(0);
	});

	test("a party is never split: it gets the hole only if all of it fits", () => {
		const party = [
			ticket(1, { partyId: "party-b" }),
			ticket(2, { partyId: "party-b" }),
		];
		// One seat open: the party of two waits, the solo merc behind it fills it.
		const solo = ticket(3);
		const plan = seatOf([shortServer()], [...party, solo]);
		expect(plan.seats.has(party[0]!._id)).toBe(false);
		expect(plan.seats.has(party[1]!._id)).toBe(false);
		expect(plan.seats.get(solo._id)?.serverId).toBe("missions-short");
		// Two seats open: the party goes in together.
		const room = seatOf([shortServer({ openRedSlots: 2, players: 4 })], party);
		expect(room.seats.get(party[0]!._id)?.serverId).toBe("missions-short");
		expect(room.seats.get(party[1]!._id)?.serverId).toBe("missions-short");
	});

	test("crew slots still rank above a short-handed run", () => {
		const crewMerc = ticket(1);
		const plan = seatOf(
			[
				shortServer(),
				server({
					crewHeld: [crewMerc._id],
					crewHeldUntil: new Date(NOW + 120_000),
					players: 3,
					serverId: "missions-crew",
				}),
			],
			[crewMerc]
		);
		expect(plan.seats.get(crewMerc._id)?.serverId).toBe("missions-crew");
	});

	test("a seat held in the reconnect grace is not offered", () => {
		// The merc who crashed is listed in crewHeld: the server is full.
		const plan = seatOf(
			[
				shortServer({
					crewHeld: ["76561198000009999"],
					crewHeldUntil: new Date(NOW + 120_000),
					maxPlayers: 6,
					openRedSlots: 0,
					players: 5,
				}),
			],
			[ticket(1)]
		);
		expect(plan.seats.size).toBe(0);
		expect(plan.openSlots).toBe(0);
	});

	test("a heartbeat from an older plugin counts as between runs", () => {
		const plan = seatOf(
			[server({ players: 3 })],
			[ticket(1, { joinInProgress: false })]
		);
		expect(plan.seats.get(ticket(1)._id)?.inProgress).toBeNull();
	});
});

function entry(mapId: string): PlaylistEntry {
	return {
		aotRouteId: null,
		aotSide: null,
		contractId: null,
		difficulty: "advanced",
		id: `missions:${mapId}`,
		mapId,
		mapLabel: mapId,
		mode: "rift",
		objective: "none",
		popfile: null,
		startWave: 1,
		subtitle: "",
		title: mapId,
		waves: 6,
		workshopId: null,
	};
}

describe("backfill: a squad whose run is over", () => {
	const MANNWORKS = entry("mvm_mannworks");
	const DECOY = entry("mvm_decoy");
	// The run on Mannworks was won: the squad is on until the next map loads.
	const finished = server({
		players: 3,
		runInProgress: false,
		serverId: "missions-finished",
		status: "starting",
	});
	const empty = server({
		map: "mvm_decoy",
		serverId: "missions-empty",
		status: "quiet",
	});
	const seated = (
		merc: StoredQueueTicket,
		heartbeats: StoredServerHeartbeat[],
		entries: PlaylistEntry[]
	) =>
		planPlaylist("missions", { heartbeats, held: [], tickets: [merc] }, NOW, {
			entries,
		}).seats.get(merc._id);

	test("a merc who asked for the finished mission gets a server that loads it", () => {
		const merc = ticket(1, { entryIds: [MANNWORKS.id] });
		const seat = seated(merc, [finished, empty], [MANNWORKS, DECOY]);
		expect(seat?.serverId).toBe("missions-empty");
		expect(seat?.order).toEqual([MANNWORKS.id]);
		// With no other server the merc waits: this one is about to leave.
		expect(seated(merc, [finished], [MANNWORKS, DECOY])).toBeUndefined();
	});

	test("a merc who takes any mission joins the squad for its next one", () => {
		const seat = seated(ticket(1), [finished, empty], [MANNWORKS, DECOY]);
		expect(seat?.serverId).toBe("missions-finished");
		expect(seat?.entryId).toBeNull();
	});

	test("the only mission of a window comes again on the same server", () => {
		const merc = ticket(1, { entryIds: [MANNWORKS.id] });
		const seat = seated(merc, [finished, empty], [MANNWORKS]);
		expect(seat?.serverId).toBe("missions-finished");
	});

	test("a squad on the mission before its first wave is still filled", () => {
		const merc = ticket(1, { entryIds: [MANNWORKS.id] });
		const gathering = server({ players: 3, serverId: "missions-gather" });
		const seat = seated(merc, [gathering, empty], [MANNWORKS, DECOY]);
		expect(seat?.serverId).toBe("missions-gather");
	});
});

describe("backfill: squads gathering before their run", () => {
	// A merc in Singapore: the empty server is closer than the gathering one,
	// and both are within the merc's own ping limit.
	const pings = { "ap-southeast": 20, "eu-central": 90 };

	test("a squad waiting to start is filled before a closer empty server", () => {
		const plan = seatOf(
			[
				server({ location: "sin", players: 0, serverId: "missions-empty" }),
				server({ location: "fsn1", players: 2, serverId: "missions-gather" }),
			],
			[ticket(1, { pings })]
		);
		expect(plan.seats.get(ticket(1)._id)?.serverId).toBe("missions-gather");
	});

	test("held slots and a returning crew make a squad that is gathering", () => {
		const held = ticket(9, {
			match: {
				connectAddress: "203.0.113.5:27015",
				expiresAt: new Date(NOW + 60_000),
				label: "Example Missions",
				playersAtHold: 0,
				serverId: "missions-held",
			},
		});
		const byHold = seatOf(
			[
				server({ location: "sin", serverId: "missions-empty" }),
				server({ location: "fsn1", serverId: "missions-held" }),
			],
			[ticket(1, { pings })],
			[held]
		);
		expect(byHold.seats.get(ticket(1)._id)?.serverId).toBe("missions-held");
		const byCrew = seatOf(
			[
				server({ location: "sin", serverId: "missions-empty" }),
				server({
					crewHeld: ["76561198000009999"],
					crewHeldUntil: new Date(NOW + 120_000),
					location: "fsn1",
					serverId: "missions-crew",
				}),
			],
			[ticket(1, { pings })]
		);
		expect(byCrew.seats.get(ticket(1)._id)?.serverId).toBe("missions-crew");
	});

	test("a short-handed run still comes before a gathering squad", () => {
		const plan = seatOf(
			[server({ players: 3, serverId: "missions-gather" }), shortServer()],
			[ticket(1)]
		);
		expect(plan.seats.get(ticket(1)._id)?.serverId).toBe("missions-short");
	});

	test("a server too far for the merc's own limit is never chosen", () => {
		const plan = seatOf(
			[
				server({ location: "sin", serverId: "missions-empty" }),
				server({ location: "fsn1", players: 2, serverId: "missions-gather" }),
			],
			[ticket(1, { pingLimit: 60, pings })]
		);
		expect(plan.seats.get(ticket(1)._id)?.serverId).toBe("missions-empty");
	});

	test("a run already under way is not a gathering squad", () => {
		const plan = seatOf(
			[
				server({ location: "sin", serverId: "missions-empty" }),
				server({
					location: "fsn1",
					maxPlayers: 6,
					players: 4,
					runInProgress: true,
					serverId: "missions-running",
					wave: 2,
					waves: 6,
				}),
			],
			[ticket(1, { pings })]
		);
		expect(plan.seats.get(ticket(1)._id)?.serverId).toBe("missions-empty");
	});
});
