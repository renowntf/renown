import { describe, expect, test } from "bun:test";

import { alchemy, NOW, report } from "./alchemy-fleet-fakes";
import type { StoredServerHeartbeat } from "./domain";
import { planPlaylist, type StoredQueueTicket } from "./matchmaking";
import { liveMatchReportSchema, serverHeartbeatSchema } from "./schemas";
import { AlchemyFleet, parseFleetPools } from "./services/alchemy-fleet";

// Free-for-all Expeditions (game-data expeditions.ts): the queue's pick of a
// drop-in server, the size of the reports, and the always-on fleet setting.
// Example servers and mercs only.

function server(
	fields: Partial<StoredServerHeartbeat> = {}
): StoredServerHeartbeat {
	return {
		connectAddress: "203.0.113.20:27015",
		label: "Example Expeditions",
		map: "mvm_bigrock",
		maxPlayers: 30,
		missionId: "mvm_bigrock",
		mode: "expedition",
		players: 10,
		playlistId: "expeditions",
		runInProgress: true,
		sequence: 1,
		serverId: "expeditions-eu",
		status: "live",
		syncedAt: new Date(NOW),
		wave: 40,
		waves: 0,
		...fields,
	};
}

function ticket(
	order: number,
	fields: Partial<StoredQueueTicket> = {}
): StoredQueueTicket {
	return {
		_id: `7656119800000020${order}`,
		displayName: `Example Merc ${order}`,
		expiresAt: new Date(NOW + 300_000),
		joinedAt: new Date(NOW - 1000),
		playlistId: "expeditions",
		seenAt: new Date(NOW),
		userId: `user-${order}`,
		...fields,
	};
}

function seat(
	heartbeats: StoredServerHeartbeat[],
	tickets: StoredQueueTicket[],
	dropIn = true
) {
	return planPlaylist("expeditions", { heartbeats, held: [], tickets }, NOW, {
		dropIn,
		teamSize: 30,
	});
}

const EU = server({ location: "nbg1", serverId: "expeditions-eu" });
const US = server({
	connectAddress: "203.0.113.21:27015",
	location: "ash",
	players: 25,
	serverId: "expeditions-us",
});

describe("Join now: the best drop-in server for the whole group", () => {
	test("the lowest worst ping wins over the busier server", () => {
		const party = [1, 2, 3].map((order) =>
			ticket(order, {
				partyId: "party-a",
				pings: { "eu-central": 40 + order, "us-east": 140 },
			})
		);
		const plan = seat([US, EU], party);
		for (const member of party) {
			expect(plan.seats.get(member._id)?.serverId).toBe("expeditions-eu");
		}
	});

	test("a server without room for the whole party is skipped", () => {
		const full = server({ location: "nbg1", players: 28 });
		const party = [1, 2, 3].map((order) =>
			ticket(order, {
				partyId: "party-b",
				pings: { "eu-central": 30, "us-east": 150 },
			})
		);
		const plan = seat([full, US], party);
		expect(plan.seats.get(party[0]?._id ?? "")?.serverId).toBe(
			"expeditions-us"
		);
	});

	test("a member's own ping limit is honoured", () => {
		const solo = ticket(1, {
			pingLimit: 80,
			pings: { "eu-central": 200, "us-east": 50 },
		});
		expect(seat([EU, US], [solo]).seats.get(solo._id)?.serverId).toBe(
			"expeditions-us"
		);
	});

	test("any map and a run in progress will do, missions picked or not", () => {
		const picky = ticket(1, {
			entryIds: ["expeditions:mvm_coaltown"],
			joinInProgress: false,
		});
		expect(seat([EU], [picky]).seats.get(picky._id)?.serverId).toBe(
			"expeditions-eu"
		);
		// The same ticket on a playlist that is not drop-in waits.
		expect(seat([EU], [picky], false).seats.size).toBe(0);
	});

	test("a seat is answered at once, with the connect string", () => {
		const solo = ticket(1);
		const placed = seat([EU], [solo]).seats.get(solo._id);
		expect(placed?.connectAddress).toBe("203.0.113.20:27015");
		expect(placed?.preparing).toBe(false);
	});
});

describe("reports from a 30-merc Expedition", () => {
	test("a heartbeat with 30 mercs is valid, an older one with its threat too", () => {
		const fields = {
			connectAddress: "203.0.113.20:27015",
			label: "expeditions-01",
			map: "mvm_bigrock",
			missionId: "mvm_bigrock",
			mode: "expedition",
			sequence: 3,
			serverId: "expeditions-01",
			status: "live",
			syncedAt: new Date(NOW).toISOString(),
		};
		expect(
			serverHeartbeatSchema.safeParse({
				...fields,
				maxPlayers: 30,
				players: 30,
				robotsAtOnce: 24,
				threat: 41,
			}).success
		).toBe(true);
		expect(
			serverHeartbeatSchema.safeParse({ ...fields, maxPlayers: 10, players: 4 })
				.success
		).toBe(true);
		expect(
			serverHeartbeatSchema.safeParse({
				...fields,
				maxPlayers: 30,
				players: 31,
			}).success
		).toBe(false);
	});

	test("the live report takes 30 mercs, and drops an older plugin's threat", () => {
		const syncedAt = new Date(NOW).toISOString();
		const report = liveMatchReportSchema.parse({
			connectAddress: "203.0.113.20:27015",
			ducksEarned: 0,
			label: "expeditions-01",
			map: "mvm_bigrock",
			maxPlayers: 30,
			missionId: "mvm_bigrock",
			mode: "expedition",
			phase: "wave",
			players: [],
			robotsAtOnce: 24,
			runId: "mvm_bigrock-s1764547200",
			serverId: "expeditions-01",
			startedAt: syncedAt,
			syncedAt,
			threat: 12,
			wave: 3,
			waveStars: [],
		});
		expect(report.maxPlayers).toBe(30);
		expect(report).not.toHaveProperty("robotsAtOnce");
		expect(report).not.toHaveProperty("threat");
	});
});

describe("RENOWN_EXPEDITION_ALWAYS_ON", () => {
	const pools = parseFleetPools("missions=m1;expeditions=e1").pools;

	test("on: a sleeping Expedition server is woken without anyone waiting", async () => {
		const fake = alchemy({
			e1: { autoHibernate: false, status: "hibernated" },
			m1: { status: "hibernated" },
		});
		const fleet = new AlchemyFleet(fake.client, pools, new Set(["e1"]));
		const answer = await fleet.status("expeditions", NOW, []);
		expect(answer.woke).toBe(true);
		expect(fake.wakes()).toEqual(["POST /api/servers/e1/wake"]);
		// Another playlist's pool still sleeps until someone queues.
		await fleet.status("missions", NOW, []);
		expect(fake.wakes()).toEqual(["POST /api/servers/e1/wake"]);
	});

	test("on: an always-on server that is up is not flagged as billed for nothing", async () => {
		const fake = alchemy({ e1: { autoHibernate: false, status: "active" } });
		const fleet = new AlchemyFleet(fake.client, pools, new Set(["e1"]));
		const answer = await fleet.status("expeditions", NOW, [report("e1")]);
		expect(answer.warnings.join(" ")).not.toContain("does not sleep");
	});

	test("off (the default): nothing is woken for a look, and a server that never sleeps is not woken", async () => {
		const fake = alchemy({
			e1: { autoHibernate: false, status: "hibernated" },
		});
		const fleet = new AlchemyFleet(fake.client, pools);
		expect((await fleet.status("expeditions", NOW, [])).woke).toBe(false);
		expect((await fleet.start("expeditions", NOW, [])).woke).toBe(false);
		expect(fake.wakes()).toEqual([]);
	});
});
