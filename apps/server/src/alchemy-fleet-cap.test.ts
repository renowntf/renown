import { describe, expect, test } from "bun:test";

import { type FakeServer, fleetOf, NOW } from "./alchemy-fleet-fakes";
import { fleetCapOf } from "./fleet-cap-setting";

// The hard cap on servers running at once (game-data fleet-cap.ts). Example
// data only: the servers are made up. Pools: missions m1 and m2, expeditions e1.

describe("AlchemyFleet under the server cap", () => {
	test("no server is woken while the cap is reached", async () => {
		const { fleet, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { status: "active" },
			m2: { status: "hibernated" },
		});
		const answer = await fleet.start("expeditions", NOW, [], [], 1);
		expect(answer.woke).toBe(false);
		expect(answer.status.state).toBe("busy");
		expect(answer.warnings.join(" ")).toContain("cap is reached: 1 of 1");
		expect(wakes()).toEqual([]);
	});

	test("under the cap a server is woken as before", async () => {
		const { fleet, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { status: "active" },
			m2: { status: "hibernated" },
		});
		const answer = await fleet.start("expeditions", NOW, [], [], 2);
		expect(answer.woke).toBe(true);
		expect(answer.status.state).toBe("starting");
		expect(wakes()).toEqual(["POST /api/servers/e1/wake"]);
	});

	test("two playlists asking at once never both take the last place", async () => {
		const { fleet, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		const answers = await Promise.all([
			fleet.start("missions", NOW, [], [], 1),
			fleet.start("expeditions", NOW, [], [], 1),
		]);
		expect(wakes()).toHaveLength(1);
		expect(answers.map((answer) => answer.status.state).sort()).toEqual([
			"busy",
			"starting",
		]);
	});

	test("a woken server counts at once, before Alchemy shows it up", async () => {
		const { fleet, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		expect((await fleet.start("missions", NOW, [], [], 1)).woke).toBe(true);
		const next = await fleet.start("expeditions", NOW + 1000, [], [], 1);
		expect(next.woke).toBe(false);
		expect(next.status.state).toBe("busy");
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);
	});

	test("a cap of 0 starts nothing and says how to start again", async () => {
		const { fleet, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { status: "hibernated" },
			m2: { status: "hibernated" },
		});
		const answer = await fleet.start("missions", NOW, [], [], 0);
		expect(answer.status.state).toBe("busy");
		expect(answer.warnings.join(" ")).toContain("The server cap is 0");
		expect(wakes()).toEqual([]);
	});

	test("a server Alchemy does not answer for counts as running", async () => {
		const { fleet, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { readTimesOut: true, status: "hibernated" },
			m2: { status: "hibernated" },
		});
		const answer = await fleet.start("expeditions", NOW, [], [], 1);
		expect(answer.woke).toBe(false);
		expect(wakes()).toEqual([]);
		const usage = await fleet.usage(NOW);
		expect(usage.unknown).toBe(1);
		expect(usage.active).toBe(1);
	});

	test("a server the key does not have takes no place under the cap", async () => {
		const { fleet, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { missing: true, status: "active" },
			m2: { status: "hibernated" },
		});
		const answer = await fleet.start("expeditions", NOW, [], [], 1);
		expect(answer.woke).toBe(true);
		expect(wakes()).toEqual(["POST /api/servers/e1/wake"]);
	});

	test("the lobby shows a playlist as busy while the cap is reached", async () => {
		const { fleet } = fleetOf({
			e1: { status: "hibernated" },
			m1: { status: "active" },
			m2: { status: "hibernated" },
		});
		expect((await fleet.status("expeditions", NOW, [], 1)).status.state).toBe(
			"busy"
		);
		expect((await fleet.status("expeditions", NOW, [], 2)).status.state).toBe(
			"idle"
		);
		// Without a cap nothing changes from before.
		expect((await fleet.status("expeditions", NOW, [])).status.state).toBe(
			"idle"
		);
	});

	test("the warning comes once, and again after the cap freed up", async () => {
		const { fleet, servers, wakes } = fleetOf({
			e1: { status: "hibernated" },
			m1: { status: "active" },
			m2: { status: "hibernated" },
		});
		expect(
			(await fleet.start("expeditions", NOW, [], [], 1)).warnings
		).toHaveLength(1);
		expect(
			(await fleet.start("expeditions", NOW + 1000, [], [], 1)).warnings
		).toEqual([]);

		// m1 went back to sleep; once the pools are read again e1 may start.
		(servers.m1 as FakeServer).status = "hibernated";
		const freed = await fleet.start("expeditions", NOW + 20_000, [], [], 1);
		expect(freed.woke).toBe(true);
		expect(wakes()).toEqual(["POST /api/servers/e1/wake"]);

		// Now e1 holds the one place, so the cap is reached again.
		const again = await fleet.start("missions", NOW + 21_000, [], [], 1);
		expect(again.woke).toBe(false);
		expect(again.warnings.join(" ")).toContain("cap is reached");
	});

	test("usage counts the servers that run or start, by playlist", async () => {
		const { fleet } = fleetOf({
			e1: { status: "waking" },
			m1: { status: "active" },
			m2: { status: "hibernated" },
		});
		expect(await fleet.usage(NOW)).toEqual({
			active: 2,
			byPlaylist: [
				{ active: 1, playlistId: "missions", pooled: 2 },
				{ active: 1, playlistId: "expeditions", pooled: 1 },
			],
			pooled: 3,
			unknown: 0,
		});
	});
});

describe("the saved server cap", () => {
	test("is the default of 10 while Admin never set one", () => {
		expect(fleetCapOf(null)).toEqual({
			history: [],
			maxActive: 10,
			set: false,
			updatedAt: null,
			updatedBy: null,
		});
	});

	test("a broken stored value falls back to the default", () => {
		for (const maxActive of [-1, 1.5, 1001, "5", null]) {
			const cap = fleetCapOf({ _id: "current", maxActive });
			expect(cap.set).toBe(false);
			expect(cap.maxActive).toBe(10);
		}
	});

	test("a saved cap holds, with its history newest first", () => {
		const by = { id: "admin-1", name: "Example Admin" };
		const cap = fleetCapOf({
			_id: "current",
			history: [
				{ at: "2026-12-01T01:00:00.000Z", by, new: 4, old: 10 },
				{ at: "2026-12-01T02:00:00.000Z", by, new: 0, old: 4 },
				{ broken: true },
			],
			maxActive: 0,
			updatedAt: new Date("2026-12-01T02:00:00.000Z"),
			updatedBy: by,
		});
		expect(cap.maxActive).toBe(0);
		expect(cap.set).toBe(true);
		expect(cap.history.map((entry) => entry.new)).toEqual([0, 4]);
		expect(cap.updatedAt).toBe("2026-12-01T02:00:00.000Z");
		expect(cap.updatedBy).toEqual(by);
	});
});
