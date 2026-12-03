import { describe, expect, test } from "bun:test";

import type { StoredServerHeartbeat } from "./domain";
import { planPlaylist, type StoredQueueTicket } from "./matchmaking";
import {
	bestServerForGroup,
	groupPassesLimits,
	groupServerPing,
} from "./matchmaking-ping";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");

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

const EUROPE = server({ location: "fsn1", players: 4, serverId: "eu-01" });
const US_EAST = server({ location: "ash", players: 1, serverId: "use-01" });

function seatOf(
	heartbeats: StoredServerHeartbeat[],
	tickets: StoredQueueTicket[],
	steamId = tickets[0]?._id ?? ""
) {
	return planPlaylist(
		"missions",
		{ heartbeats, held: [], tickets },
		NOW
	).seats.get(steamId);
}

describe("ping in matchmaking", () => {
	test("the worst member's ping counts for a party", () => {
		const party = [
			ticket(1, {
				partyId: "party-a",
				pings: { "eu-central": 30, "us-east": 100 },
			}),
			ticket(2, {
				partyId: "party-a",
				pings: { "eu-central": 140, "us-east": 60 },
			}),
		];
		expect(groupServerPing(party, { location: "nbg1" })).toBe(140);
		expect(groupServerPing(party, { location: "ash" })).toBe(100);
		// Europe is fuller, but the party's worst ping there is 140 against
		// 100 in US East: the tie of ranks goes to the lower ping.
		const seat = seatOf([EUROPE, US_EAST], party);
		expect(seat?.serverId).toBe("use-01");
		expect(seat?.location).toBe("ash");
	});

	test("a server above a merc's own ping limit is skipped", () => {
		const slow = { "eu-central": 180, "us-east": 40 };
		// Limit off is 150: Europe is out, US East is in.
		expect(
			seatOf([EUROPE, US_EAST], [ticket(1, { pings: slow })])?.serverId
		).toBe("use-01");
		// Only Europe is up: the ticket waits.
		expect(seatOf([EUROPE], [ticket(1, { pings: slow })])).toBeUndefined();
		// A custom limit of 200 lets it in.
		expect(
			seatOf([EUROPE], [ticket(1, { pingLimit: 200, pings: slow })])?.serverId
		).toBe("eu-01");
		// Each member's own limit: the near merc's 25 blocks Europe at 30,
		// the far merc's 350 takes it at 300.
		const party = [
			ticket(1, { partyId: "p", pingLimit: 350, pings: { "eu-central": 300 } }),
			ticket(2, { partyId: "p", pingLimit: 25, pings: { "eu-central": 30 } }),
		];
		expect(seatOf([EUROPE], party)).toBeUndefined();
		party[1] = ticket(2, {
			partyId: "p",
			pingLimit: 40,
			pings: { "eu-central": 30 },
		});
		expect(seatOf([EUROPE], party)?.serverId).toBe("eu-01");
		// A member without data does not block.
		expect(
			seatOf(
				[EUROPE],
				[
					ticket(1, { partyId: "q" }),
					ticket(2, { partyId: "q", pingLimit: 200, pings: slow }),
				]
			)?.serverId
		).toBe("eu-01");
	});

	test("without ping data the queue seats as before", () => {
		// No pings: the fuller server, as always.
		expect(seatOf([US_EAST, EUROPE], [ticket(1)])?.serverId).toBe("eu-01");
		// Pings but servers that do not say where they run.
		const unknown = [
			server({ players: 4, serverId: "missions-01" }),
			server({ players: 1, serverId: "missions-02" }),
		];
		expect(
			seatOf(unknown, [ticket(1, { pings: { "eu-central": 900 } })])?.serverId
		).toBe("missions-01");
		// A region nobody measured passes and loses no tie.
		expect(
			seatOf([EUROPE, US_EAST], [ticket(1, { pings: { "us-west": 20 } })])
				?.serverId
		).toBe("eu-01");
	});

	test("ranks come before ping", () => {
		const entries = [
			{
				id: "missions:decoy",
				mapId: "mvm_decoy",
				popfile: "mvm_decoy_advanced.pop",
			},
		] as never;
		// The far server runs the wanted mission; the near one is idle.
		const far = server({
			location: "ash",
			map: "mvm_decoy",
			missionId: "mvm_decoy_advanced",
			players: 2,
			serverId: "far",
		});
		const near = server({ location: "fsn1", players: 0, serverId: "near" });
		const plan = planPlaylist(
			"missions",
			{
				heartbeats: [far, near],
				held: [],
				tickets: [
					ticket(1, {
						entryIds: ["missions:decoy"],
						pings: { "eu-central": 20, "us-east": 110 },
					}),
				],
			},
			NOW,
			{ entries }
		);
		expect([...plan.seats.values()][0]?.serverId).toBe("far");
	});

	test("every member's own limit counts", () => {
		const members = [
			{ pingLimit: 200, pings: { "eu-central": 180 } },
			{ pingLimit: 80, pings: { "eu-central": 60, "us-east": 90 } },
		];
		expect(groupPassesLimits(members, { location: "nbg1" })).toBe(true);
		expect(groupPassesLimits(members, { location: "ash" })).toBe(false);
		expect(groupPassesLimits(members, { location: null })).toBe(true);
		expect(groupPassesLimits([{}], { location: "sin" })).toBe(true);
	});

	test("a drop-in server: fits every member's limit, lowest worst ping", () => {
		const near = {
			pingLimit: 100,
			pings: { "eu-central": 40, "us-east": 120 },
		};
		const far = {
			pingLimit: null,
			pings: { "eu-central": 140, "us-east": 60 },
		};
		const members = [near, far];
		const servers = [
			{ id: "ash", location: "ash" },
			{ id: "nbg1", location: "nbg1" },
			{ id: "nowhere", location: null },
		];
		expect(bestServerForGroup(members, servers)?.id).toBe("nbg1");
		const relaxed = [{ ...near, pingLimit: 150 }, far];
		expect(bestServerForGroup(relaxed, servers)?.id).toBe("ash");
		expect(
			bestServerForGroup([{ ...near, pingLimit: 25 }], servers.slice(0, 2))
		).toBeUndefined();
		expect(bestServerForGroup([{}], servers)?.id).toBe("ash");
	});
});
