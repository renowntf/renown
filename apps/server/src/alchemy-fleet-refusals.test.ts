import { describe, expect, test } from "bun:test";
import { AlchemyFleet, parseFleetPools } from "./services/alchemy-fleet";
import {
	alchemy,
	type FakeServer,
	fleetOf,
	NOW,
	report,
} from "./alchemy-fleet-fakes";

describe("AlchemyFleet", () => {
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
