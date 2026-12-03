import { describe, expect, test } from "bun:test";
import {
	parseFleetPools,
	reportsByServer,
	reportsFrom,
} from "./services/alchemy-fleet";
import { type FakeServer, fleetOf, NOW, report } from "./alchemy-fleet-fakes";

describe("parseFleetPools", () => {
	test("reads the servers of each playlist", () => {
		const { pools, problems } = parseFleetPools(
			"missions=m1,m2;expeditions=e1"
		);
		expect(problems).toEqual([]);
		expect(pools.get("missions")).toEqual(["m1", "m2"]);
		expect(pools.get("expeditions")).toEqual(["e1"]);
		expect(pools.has("blitz")).toBe(false);
	});

	test("reports an unknown playlist and a server listed twice", () => {
		const { pools, problems } = parseFleetPools(
			"missions=m1;raids=r1;expeditions=m1,e1"
		);
		expect(pools.get("missions")).toEqual(["m1"]);
		expect(pools.get("expeditions")).toEqual(["e1"]);
		expect(problems).toHaveLength(2);
	});

	test("an empty setting has no pools", () => {
		expect(parseFleetPools(undefined).pools.size).toBe(0);
		expect(parseFleetPools("").pools.size).toBe(0);
	});
});

describe("reportsFrom", () => {
	const server = {
		connectAddress: "198.51.100.7:27025",
		hostname: "node-7.alchemy.example",
		id: "srv_1",
		ipv4: "198.51.100.7",
		ipv6: null,
		name: "Missions SG 1",
		slug: "missions-sg-1",
	} as Parameters<typeof reportsFrom>[1];

	test("ties a report to a server by name", () => {
		expect(
			reportsFrom({ connectAddress: null, serverId: "missions-sg-1" }, server)
		).toBe(true);
		expect(
			reportsFrom({ connectAddress: null, serverId: "Missions SG 1" }, server)
		).toBe(true);
		expect(
			reportsFrom({ connectAddress: null, serverId: "missions-sg-2" }, server)
		).toBe(false);
	});

	test("ties a report to a server by address", () => {
		const from = (connectAddress: string) =>
			reportsFrom({ connectAddress, serverId: "other" }, server);
		expect(from("198.51.100.7:27025")).toBe(true);
		expect(from("NODE-7.alchemy.example:27025")).toBe(true);
		// Another game server on the same machine.
		expect(from("198.51.100.7:27015")).toBe(false);
		expect(from("198.51.100.8:27025")).toBe(false);
		// Without a port nobody can tell the two apart.
		expect(from("198.51.100.7")).toBe(false);
		expect(
			reportsFrom(
				{ connectAddress: "198.51.100.7:27025", serverId: "other" },
				{ ...server, connectAddress: null }
			)
		).toBe(false);
	});

	test("a report counts for one server, and its name outranks its address", () => {
		const twin = {
			...server,
			id: "srv_2",
			name: "Missions SG 2",
			slug: "missions-sg-2",
		};
		const named = {
			connectAddress: "198.51.100.7:27025",
			serverId: "missions-sg-2",
		};
		const reports = reportsByServer([named], [server, twin]);
		expect(reports.get("srv_1")).toBeUndefined();
		expect(reports.get("srv_2")).toEqual([named]);
	});
});

describe("AlchemyFleet", () => {
	test("a playlist without a pool is off and asks Alchemy nothing", async () => {
		const { calls, fleet } = fleetOf({});
		expect((await fleet.start("blitz", NOW, [])).status.state).toBe("off");
		expect(calls).toEqual([]);
	});

	test("sleeping servers are idle until a player queues", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		expect((await fleet.status("missions", NOW, [])).status).toEqual({
			etaSeconds: null,
			state: "idle",
		});
		expect(wakes()).toEqual([]);
	});

	test("start wakes one sleeping server and reports it as starting", async () => {
		const { fleet, servers, wakes } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		const started = await fleet.start("missions", NOW, []);
		expect(started.status.state).toBe("starting");
		expect(started.status.etaSeconds).toBe(150);
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);
		expect(servers.m2?.status).toBe("hibernated");
	});

	test("asking again while a server comes up wakes no second one", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		await fleet.start("missions", NOW, []);
		for (const later of [2000, 30_000, 60_000]) {
			const again = await fleet.start("missions", NOW + later, []);
			expect(again.status.state).toBe("starting");
		}
		expect(wakes()).toHaveLength(1);
		const status = await fleet.status("missions", NOW + 60_000, []);
		expect(status.status.etaSeconds).toBe(90);
	});

	test("a woken server counts as starting until its game reports to Renown", async () => {
		const { fleet, servers, wakes } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		await fleet.start("missions", NOW, []);
		(servers.m1 as FakeServer).status = "active";

		const up = await fleet.start("missions", NOW + 40_000, []);
		expect(up.status).toEqual({ etaSeconds: 90, state: "starting" });

		// Awake for minutes, but the game has not reported: still starting,
		// and no second server is woken for the same players.
		for (const later of [131_000, 240_000, 500_000]) {
			const waiting = await fleet.start("missions", NOW + later, []);
			expect(waiting.status).toEqual({ etaSeconds: null, state: "starting" });
		}
		expect(wakes()).toHaveLength(1);

		// The game reports and the server is still full: now the second one
		// is woken.
		const full = await fleet.start("missions", NOW + 510_000, [report("m1")]);
		expect(full.status.state).toBe("starting");
		expect(wakes()).toEqual([
			"POST /api/servers/m1/wake",
			"POST /api/servers/m2/wake",
		]);
	});

	test("a server that never reports is given up on and left asleep for an hour", async () => {
		const { fleet, servers, wakes } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		const m1 = servers.m1 as FakeServer;
		const m2 = servers.m2 as FakeServer;
		await fleet.start("missions", NOW, []);
		m1.status = "active";
		await fleet.start("missions", NOW + 60_000, []);

		// Ten minutes after it was first seen coming up, m1 is given up on
		// with one warning, and m2 gets its turn.
		const gaveUp = await fleet.start("missions", NOW + 661_000, []);
		expect(gaveUp.warnings).toHaveLength(1);
		expect(gaveUp.warnings[0]).toContain("no Renown server reports");
		expect(wakes()).toEqual([
			"POST /api/servers/m1/wake",
			"POST /api/servers/m2/wake",
		]);

		// Both went back to sleep without ever reporting. Neither is woken
		// again while its hour runs, however often a player asks.
		m1.status = "hibernated";
		m2.status = "active";
		await fleet.start("missions", NOW + 700_000, []);
		await fleet.start("missions", NOW + 1_302_000, []);
		m2.status = "hibernated";
		for (const later of [1_400_000, 2_400_000, 3_600_000]) {
			const asked = await fleet.start("missions", NOW + later, []);
			expect(asked.status.state).toBe("busy");
		}
		expect(wakes()).toHaveLength(2);
		expect(
			(await fleet.status("missions", NOW + 3_700_000, [])).status.state
		).toBe("busy");

		// After its hour m1 gets another try.
		const retried = await fleet.start("missions", NOW + 4_300_000, []);
		expect(retried.status.state).toBe("starting");
		expect(wakes()).toHaveLength(3);
	});

	test("a server that stays silent is left asleep twice as long each time", async () => {
		const { fleet, servers, wakes } = fleetOf(
			{ m1: { status: "hibernated" } },
			"missions=m1"
		);
		const m1 = servers.m1 as FakeServer;
		const HOUR = 3_600_000;
		// Wakes the server at `at`, lets it sit silent for its ten minutes,
		// and returns the warning of the give-up.
		const silentStart = async (at: number) => {
			await fleet.start("missions", at, []);
			m1.status = "active";
			await fleet.start("missions", at + 5000, []);
			const gaveUp = await fleet.start("missions", at + 606_000, []);
			m1.status = "hibernated";
			return gaveUp.warnings.join(" ");
		};

		expect(await silentStart(NOW)).toContain("for 1 h");
		// One hour of rest after the first silent start: 70 minutes in all.
		const second = NOW + 4_300_000;
		expect(
			(await fleet.start("missions", NOW + 4_100_000, [])).status.state
		).toBe("busy");
		expect(await silentStart(second)).toContain("for 2 h");
		// Two hours of rest now, so one hour later nothing is woken.
		expect(
			(await fleet.start("missions", second + HOUR + 700_000, [])).status.state
		).toBe("busy");
		expect(wakes()).toHaveLength(2);
		const third = await fleet.start(
			"missions",
			second + 2 * HOUR + 700_000,
			[]
		);
		expect(third.status.state).toBe("starting");
		expect(wakes()).toHaveLength(3);
	});

	test("no second server is woken while Alchemy does not answer for the first", async () => {
		const { fleet, servers, wakes } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		const m1 = servers.m1 as FakeServer;
		await fleet.start("missions", NOW, []);
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);

		// The reads of the waking server get no answer for a while.
		m1.readTimesOut = true;
		for (const later of [5000, 10_000, 60_000, 200_000]) {
			const asked = await fleet.start("missions", NOW + later, []);
			expect(asked.status.state).toBe("starting");
			expect(asked.woke).toBe(false);
		}
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);
		expect(servers.m2?.status).toBe("hibernated");

		// It answers again and its game reports. Now it is one of the pool.
		m1.readTimesOut = false;
		m1.status = "active";
		const up = await fleet.status("missions", NOW + 210_000, [report("m1")]);
		expect(up.status.state).toBe("idle");
	});

	test("a sleeping server Alchemy stops answering for does not hold the others back", async () => {
		const { fleet, servers, wakes } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		// Both were read as asleep. Then the reads of m1 fail.
		expect((await fleet.status("missions", NOW, [])).status.state).toBe("idle");
		(servers.m1 as FakeServer).readTimesOut = true;
		const started = await fleet.start("missions", NOW + 11_000, []);
		expect(started.status.state).toBe("starting");
		expect(wakes()).toEqual(["POST /api/servers/m2/wake"]);
	});

	test("after a restart a server that cannot be read holds wakes back for ten minutes at most", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { readTimesOut: true, status: "waking" },
			m2: { status: "hibernated" },
		});
		// This process never read m1: it may be on its way up.
		for (const later of [0, 60_000, 590_000]) {
			const asked = await fleet.start("missions", NOW + later, []);
			expect(asked.status.state).toBe("busy");
		}
		expect(
			(await fleet.status("missions", NOW + 595_000, [])).status.state
		).toBe("busy");
		expect(wakes()).toEqual([]);

		const later = await fleet.start("missions", NOW + 601_000, []);
		expect(later.status.state).toBe("starting");
		expect(wakes()).toEqual(["POST /api/servers/m2/wake"]);
	});

	test("a wake Alchemy answers with a server error counts as sent", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { status: "hibernated", wakeBreaks: true },
			m2: { status: "hibernated" },
		});
		await expect(fleet.start("missions", NOW, [])).rejects.toThrow();
		for (const later of [4000, 31_000, 90_000]) {
			const again = await fleet.start("missions", NOW + later, []);
			expect(again.status.state).toBe("starting");
		}
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);
	});

	test("a restart while a server comes up wakes no second one", async () => {
		const servers: Record<string, FakeServer> = {
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		};
		const before = fleetOf(servers);
		await before.fleet.start("missions", NOW, []);
		(servers.m1 as FakeServer).status = "active";

		// A new process knows nothing of the wake. It sees an awake server
		// whose game has not reported, and waits for it.
		const after = fleetOf(servers);
		const asked = await after.fleet.start("missions", NOW + 30_000, []);
		expect(asked.status).toEqual({ etaSeconds: null, state: "starting" });
		expect(after.wakes()).toEqual([]);
	});

	test("a wake whose answer never arrives counts as sent", async () => {
		const { fleet, servers, wakes } = fleetOf({
			m1: { status: "hibernated", wakeTimesOut: true },
			m2: { status: "hibernated" },
		});
		await expect(fleet.start("missions", NOW, [])).rejects.toThrow();
		// Alchemy still shows the server as asleep for a moment.
		for (const later of [4000, 8000, 20_000]) {
			const again = await fleet.start("missions", NOW + later, []);
			expect(again.status.state).toBe("starting");
		}
		(servers.m1 as FakeServer).status = "waking";
		const later = await fleet.start("missions", NOW + 60_000, []);
		expect(later.status.state).toBe("starting");
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);
		expect(servers.m2?.status).toBe("hibernated");
	});
});
