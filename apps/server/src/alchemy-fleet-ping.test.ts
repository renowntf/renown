import { describe, expect, test } from "bun:test";

import { fleetOf, NOW } from "./alchemy-fleet-fakes";

// Which sleeping server the fleet wakes for players with ping limits
// (matchmaking-settings.ts). Example servers and pings only.

/** Two sleeping servers, new for each test: a wake changes them. */
function servers() {
	return {
		m1: { location: "sin", status: "hibernated" as const },
		m2: { location: "nbg1", status: "hibernated" as const },
	};
}

describe("AlchemyFleet and ping limits", () => {
	test("it wakes the region within every limit that the slowest pings best", async () => {
		const { fleet, wakes } = fleetOf(servers());
		const started = await fleet.start(
			"missions",
			NOW,
			[],
			[
				{ pingLimit: null, pings: { "ap-southeast": 140, "eu-central": 40 } },
				{ pingLimit: 300, pings: { "ap-southeast": 90, "eu-central": 250 } },
			]
		);
		// Asia: worst 140, within both. Europe: 250, within the second's 300
		// but over the first's default 150.
		expect(started.status.state).toBe("starting");
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);
	});

	test("the lower worst ping wins when both regions pass", async () => {
		const { fleet, wakes } = fleetOf(servers());
		await fleet.start(
			"missions",
			NOW,
			[],
			[{ pingLimit: 350, pings: { "ap-southeast": 200, "eu-central": 60 } }]
		);
		expect(wakes()).toEqual(["POST /api/servers/m2/wake"]);
	});

	test("no region within everyone's limit wakes nothing, and the queue keeps searching", async () => {
		const { fleet, wakes } = fleetOf(servers());
		const started = await fleet.start(
			"missions",
			NOW,
			[],
			[
				{ pingLimit: 80, pings: { "ap-southeast": 250, "eu-central": 30 } },
				{ pingLimit: 350, pings: { "ap-southeast": 100, "eu-central": 380 } },
			]
		);
		expect(started.woke).toBe(false);
		expect(started.status.state).toBe("busy");
		expect(wakes()).toEqual([]);
	});

	test("without ping data the first sleeping server wakes, as before", async () => {
		const { fleet, wakes } = fleetOf(servers());
		await fleet.start("missions", NOW, [], [{ pingLimit: 25 }]);
		expect(wakes()).toEqual(["POST /api/servers/m1/wake"]);
	});
});
