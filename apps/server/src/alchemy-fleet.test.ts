import { describe, expect, test } from "bun:test";
import { GameCloud, type ServerStatus } from "@amajorai/gamecloud";

import {
	AlchemyFleet,
	type LiveServer,
	parseFleetPools,
	reportsByServer,
	reportsFrom,
} from "./services/alchemy-fleet";

// The fleet runs against the real SDK here. Only the network is replaced: a
// small stand-in answers the two Alchemy routes the fleet calls.

const NOW = Date.parse("2026-11-28T12:00:00.000Z");
const KEY = "agc_example_key_0123456789";

type FakeServer = {
	autoHibernate?: boolean;
	/** Empty minutes before the server sleeps by itself. */
	idleMinutes?: number;
	/** Alchemy answers a read of this server with 404. */
	missing?: boolean;
	/** A read of this server gets no answer. */
	readTimesOut?: boolean;
	status: ServerStatus;
	/** Alchemy starts the wake, then answers with a 500. */
	wakeBreaks?: boolean;
	/** Alchemy answers a wake of this server with an error. */
	wakeFails?: boolean;
	/** The wake reaches Alchemy, but its answer never arrives. */
	wakeTimesOut?: boolean;
};

/** A report to Renown from the game on Alchemy server `id`. */
function report(id: string): LiveServer {
	return { connectAddress: `${id}.example:27015`, serverId: id };
}

function alchemy(servers: Record<string, FakeServer>, apiKey = KEY) {
	const calls: string[] = [];
	let down = false;
	const fetch = (async (input: Request | string | URL, init?: RequestInit) => {
		const request =
			input instanceof Request
				? new Request(input, init)
				: new Request(String(input), init);
		const { pathname } = new URL(request.url);
		calls.push(`${request.method} ${pathname}`);
		if (down) {
			throw new TypeError("fetch failed");
		}
		if (request.headers.get("authorization") !== `Bearer ${KEY}`) {
			return Response.json(
				{ error: { code: "unauthorized", message: "No key" } },
				{ status: 401 }
			);
		}
		const [, id, action] =
			/^\/api\/servers\/([^/]+)(?:\/(wake))?$/.exec(pathname) ?? [];
		const server = id ? servers[id] : undefined;
		if (!(id && server) || server.missing) {
			return Response.json(
				{ error: { code: "not_found", message: "No such server" } },
				{ status: 404 }
			);
		}
		if (action !== "wake" && server.readTimesOut) {
			throw new TypeError("fetch failed");
		}
		if (action === "wake") {
			if (server.wakeBreaks) {
				server.status = "waking";
				return Response.json(
					{ error: { code: "internal", message: "Try again" } },
					{ status: 500 }
				);
			}
			if (server.wakeFails || server.status !== "hibernated") {
				return Response.json(
					{ error: { code: "conflict", message: "Not asleep" } },
					{ status: 409 }
				);
			}
			if (server.wakeTimesOut) {
				throw new TypeError("fetch failed");
			}
			server.status = "waking";
		}
		return Response.json({
			autoHibernate: {
				enabled: server.autoHibernate ?? true,
				idleMinutes: server.idleMinutes ?? 15,
			},
			connectAddress: `${id}.example:27015`,
			id,
			name: `Renown ${id}`,
			slug: id,
			status: server.status,
		});
	}) as typeof globalThis.fetch;

	const client = new GameCloud({
		apiKey,
		baseUrl: "https://alchemy.example",
		fetch,
		maxRetries: 0,
	});
	return {
		calls,
		client,
		fail(on: boolean) {
			down = on;
		},
		wakes: () => calls.filter((call) => call.endsWith("/wake")),
	};
}

function fleetOf(
	servers: Record<string, FakeServer>,
	pools = "missions=m1,m2;expeditions=e1"
) {
	const fake = alchemy(servers);
	const fleet = new AlchemyFleet(fake.client, parseFleetPools(pools).pools);
	return { ...fake, fleet, servers };
}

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

	test("after a refused wake no other server is woken at once", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { status: "hibernated", wakeFails: true },
			m2: { status: "hibernated" },
		});
		await expect(fleet.start("missions", NOW, [])).rejects.toThrow();
		for (const later of [4000, 12_000, 29_000]) {
			const again = await fleet.start("missions", NOW + later, []);
			expect(again.status.state).toBe("busy");
		}
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);

		// Half a minute later the next server gets its turn.
		const next = await fleet.start("missions", NOW + 31_000, []);
		expect(next.status.state).toBe("starting");
		expect(wakes()).toEqual([
			"POST /api/servers/m1/wake",
			"POST /api/servers/m2/wake",
		]);
	});

	test("a server that would not go back to sleep is never woken", async () => {
		const { fleet, wakes } = fleetOf(
			{ m1: { autoHibernate: false, status: "hibernated" } },
			"missions=m1"
		);
		const first = await fleet.start("missions", NOW, []);
		expect(first.status.state).toBe("busy");
		expect(first.warnings).toHaveLength(1);
		expect(first.warnings[0]).toContain("auto-hibernate is off");
		const again = await fleet.start("missions", NOW + 60_000, []);
		expect(again.warnings).toEqual([]);
		expect(
			(await fleet.status("missions", NOW + 61_000, [])).status.state
		).toBe("busy");
		expect(wakes()).toEqual([]);
	});

	test("a server that stays awake for hours when empty is never woken", async () => {
		const { fleet, wakes } = fleetOf(
			{ m1: { idleMinutes: 240, status: "hibernated" } },
			"missions=m1"
		);
		const first = await fleet.start("missions", NOW, []);
		expect(first.status.state).toBe("busy");
		expect(first.warnings[0]).toContain("at most 60 idle minutes");
		expect(wakes()).toEqual([]);
	});

	test("a server Alchemy does not know is skipped, and the rest still work", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { missing: true, status: "hibernated" },
			m2: { status: "hibernated" },
		});
		const first = await fleet.status("missions", NOW, []);
		expect(first.status.state).toBe("idle");
		expect(first.warnings).toHaveLength(1);
		expect(first.warnings[0]).toContain("m1 cannot be read (404 not_found)");

		const started = await fleet.start("missions", NOW + 1000, []);
		expect(started.status.state).toBe("starting");
		expect(started.warnings).toEqual([]);
		expect(wakes()).toEqual(["POST /api/servers/m2/wake"]);
	});

	test("names the servers that still report but are asleep", async () => {
		const { fleet, servers } = fleetOf({
			m1: { status: "hibernating" },
			m2: { status: "active" },
		});
		const live = [report("m1"), report("m2")];
		expect((await fleet.status("missions", NOW, live)).asleep).toEqual(["m1"]);

		(servers.m1 as FakeServer).status = "hibernated";
		const later = await fleet.status("missions", NOW + 11_000, live);
		expect(later.asleep).toEqual(["m1"]);
		expect(later.status.state).toBe("idle");
	});

	test("with every server awake and reporting the fleet is busy", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { status: "active" },
			m2: { status: "active" },
		});
		const live = [report("m1"), report("m2")];
		expect((await fleet.start("missions", NOW, live)).status.state).toBe(
			"busy"
		);
		expect((await fleet.status("missions", NOW, live)).status.state).toBe(
			"busy"
		);
		expect(wakes()).toEqual([]);
	});

	test("a server on its way to sleep is woken once it sleeps", async () => {
		const { fleet, servers, wakes } = fleetOf({
			e1: { status: "hibernating" },
		});
		expect((await fleet.status("expeditions", NOW, [])).status.state).toBe(
			"idle"
		);
		expect((await fleet.start("expeditions", NOW, [])).status).toEqual({
			etaSeconds: null,
			state: "starting",
		});
		expect(wakes()).toEqual([]);

		(servers.e1 as FakeServer).status = "hibernated";
		const woken = await fleet.start("expeditions", NOW + 5000, []);
		expect(woken.status.state).toBe("starting");
		expect(wakes()).toEqual(["POST /api/servers/e1/wake"]);
	});

	test("a broken server is skipped and reported once", async () => {
		const { fleet, wakes } = fleetOf({
			m1: { status: "suspended" },
			m2: { status: "hibernated" },
		});
		const first = await fleet.status("missions", NOW, []);
		expect(first.status.state).toBe("idle");
		expect(first.warnings).toHaveLength(1);
		expect(first.warnings[0]).toContain("suspended");

		const started = await fleet.start("missions", NOW + 1000, []);
		expect(started.warnings).toEqual([]);
		expect(wakes()).toEqual(["POST /api/servers/m2/wake"]);
	});

	test("warns once about an awake server that never sleeps", async () => {
		const { fleet } = fleetOf({
			m1: { autoHibernate: false, status: "active" },
			m2: { status: "active" },
		});
		const first = await fleet.status("missions", NOW, []);
		expect(first.warnings).toHaveLength(1);
		expect(first.warnings[0]).toContain("auto-hibernate");
		expect((await fleet.status("missions", NOW + 60_000, [])).warnings).toEqual(
			[]
		);
	});

	test("reads a pool once for many questions in a row", async () => {
		const { calls, fleet } = fleetOf({
			m1: { status: "active" },
			m2: { status: "active" },
		});
		await Promise.all([
			fleet.status("missions", NOW, []),
			fleet.status("missions", NOW, []),
			fleet.start("missions", NOW + 3000, []),
		]);
		expect(calls).toHaveLength(2);
		await fleet.status("missions", NOW + 11_000, []);
		expect(calls).toHaveLength(4);
	});

	test("a failed read rejects and is not repeated for a while", async () => {
		const { calls, fail, fleet } = fleetOf({
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		fail(true);
		await expect(fleet.start("missions", NOW, [])).rejects.toThrow();
		await expect(fleet.start("missions", NOW + 5000, [])).rejects.toThrow();
		expect(calls).toHaveLength(2);

		fail(false);
		const back = await fleet.start("missions", NOW + 16_000, []);
		expect(back.status.state).toBe("starting");
	});

	test("a wake Alchemy refuses rejects, and the pool is read again", async () => {
		const { fleet, servers, wakes } = fleetOf({ e1: { status: "hibernated" } });
		// Someone else woke the server between the read and the wake.
		await fleet.status("expeditions", NOW, []);
		(servers.e1 as FakeServer).status = "waking";
		await expect(fleet.start("expeditions", NOW + 1000, [])).rejects.toThrow();
		expect(wakes()).toHaveLength(1);

		const later = await fleet.start("expeditions", NOW + 2000, []);
		expect(later.status.state).toBe("starting");
		expect(wakes()).toHaveLength(1);
	});

	test("a server whose wake failed is left alone for a while", async () => {
		// Alchemy refuses the wake, yet keeps reporting the server as asleep.
		const { fleet, wakes, servers } = fleetOf({
			e1: { status: "hibernated", wakeFails: true },
		});
		const server = servers.e1 as FakeServer;
		await expect(fleet.start("expeditions", NOW + 1000, [])).rejects.toThrow();
		for (const later of [3000, 14_000, 40_000, 60_000]) {
			const again = await fleet.start("expeditions", NOW + later, []);
			expect(again.status.state).toBe("busy");
		}
		expect(wakes()).toHaveLength(1);

		server.wakeFails = false;
		const retried = await fleet.start("expeditions", NOW + 62_000, []);
		expect(retried.status.state).toBe("starting");
		expect(wakes()).toHaveLength(2);
	});

	test("a key Alchemy does not accept rejects", async () => {
		const fake = alchemy(
			{ m1: { status: "hibernated" } },
			"agc_a_revoked_key_0123456789"
		);
		const fleet = new AlchemyFleet(
			fake.client,
			parseFleetPools("missions=m1").pools
		);
		await expect(fleet.start("missions", NOW, [])).rejects.toThrow("401");
		expect(fake.wakes()).toEqual([]);
	});
});
