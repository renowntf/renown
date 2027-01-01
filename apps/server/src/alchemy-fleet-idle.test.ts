import { describe, expect, test } from "bun:test";
import { alchemy, type FakeServer, NOW } from "./alchemy-fleet-fakes";
import { parseFleetPools } from "./services/alchemy-fleet";
import { IdleSleeper } from "./services/alchemy-fleet-idle";
import { sleepsNow } from "./services/alchemy-fleet-rules";

const MINUTE = 60_000;

describe("sleepsNow", () => {
	const at = (minutes: number) => NOW + minutes * MINUTE;

	test("an empty server stays up while its paid hour lasts", () => {
		expect(
			sleepsNow({ awakeSince: NOW, emptySince: at(20), now: at(40) })
		).toBe(false);
	});

	test("it sleeps in the last minutes of its paid hour", () => {
		expect(
			sleepsNow({ awakeSince: NOW, emptySince: at(40), now: at(55) })
		).toBe(true);
		expect(
			sleepsNow({ awakeSince: NOW, emptySince: at(100), now: at(116) })
		).toBe(true);
	});

	test("a server empty for a moment only is left alone", () => {
		expect(
			sleepsNow({ awakeSince: NOW, emptySince: at(54), now: at(56) })
		).toBe(false);
	});

	test("an hour already started is used up", () => {
		expect(
			sleepsNow({ awakeSince: NOW, emptySince: at(58), now: at(62) })
		).toBe(false);
	});
});

/** A heartbeat of a server woken `minutes` ago: one every 30 seconds since. */
function beat(serverId: string, minutes: number, empty: boolean) {
	return {
		connectAddress: `${serverId}.example:27015`,
		empty,
		sequence: minutes * 2,
		serverId,
	};
}

function sleeperOf(
	servers: Record<string, FakeServer>,
	alwaysOn: readonly string[] = []
) {
	const fake = alchemy(servers);
	const sleeper = new IdleSleeper(
		fake.client,
		parseFleetPools("missions=m1,m2;expeditions=e1").pools,
		new Set(alwaysOn)
	);
	const sleeps = () => fake.calls.filter((call) => call.endsWith("/hibernate"));
	return { ...fake, servers, sleeper, sleeps };
}

/** Heartbeats every 30 seconds from minute `from` to minute `to`. */
async function beats(
	sleeper: IdleSleeper,
	serverId: string,
	from: number,
	to: number,
	empty: (minute: number) => boolean
): Promise<(string | null)[]> {
	const answers: (string | null)[] = [];
	for (let minute = from; minute <= to; minute += 0.5) {
		answers.push(
			await sleeper.report(
				beat(serverId, minute, empty(minute)),
				NOW + minute * MINUTE
			)
		);
	}
	return answers;
}

describe("IdleSleeper", () => {
	test("a server left empty after its mission sleeps before its next paid hour", async () => {
		const { sleeper, sleeps, servers } = sleeperOf({
			m1: { status: "active" },
		});
		const answers = await beats(sleeper, "m1", 3, 58, (minute) => minute > 35);
		// Paid time starts about when the game started, a little before its
		// first heartbeat; the sleep comes 5 minutes before the hour is up.
		expect(answers.filter(Boolean)).toEqual(["Renown m1"]);
		expect(sleeps()).toEqual(["POST /api/servers/m1/hibernate"]);
		expect(servers.m1?.status).toBe("hibernating");
	});

	test("nobody on it early in the hour: it stays up for the next party", async () => {
		const { sleeper, calls } = sleeperOf({ m1: { status: "active" } });
		await beats(sleeper, "m1", 3, 40, (minute) => minute > 10);
		expect(calls).toEqual([]);
	});

	test("a server with players, a held crew or queued mercs is never put to sleep", async () => {
		const { sleeper, calls } = sleeperOf({ m1: { status: "active" } });
		await beats(sleeper, "m1", 3, 125, () => false);
		expect(calls).toEqual([]);
	});

	test("heartbeats in between do not use the paid hour up (#1157)", async () => {
		const { sleeper, sleeps } = sleeperOf({ m1: { status: "active" } });
		// Three heartbeats for every one the clock asks for.
		const busy = async (from: number, to: number) => {
			for (let minute = from; minute <= to; minute += 0.5) {
				await sleeper.report(
					{ ...beat("m1", minute, minute > 10), sequence: minute * 6 },
					NOW + minute * MINUTE
				);
			}
		};
		await busy(0.5, 50);
		expect(sleeps()).toEqual([]);
		await busy(50.5, 58);
		expect(sleeps()).toEqual(["POST /api/servers/m1/hibernate"]);
	});

	test("a server that just emptied gets a few minutes first", async () => {
		const { sleeper, sleeps } = sleeperOf({ m1: { status: "active" } });
		await beats(sleeper, "m1", 3, 57, (minute) => minute >= 55);
		expect(sleeps()).toEqual([]);
	});

	test("the API restarting does not lose the paid hour", async () => {
		const { sleeper, sleeps } = sleeperOf({ m1: { status: "active" } });
		// The first heartbeat this API sees is the game's 96th, 48 minutes in.
		await beats(sleeper, "m1", 48, 52, () => true);
		expect(sleeps()).toEqual([]);
		await beats(sleeper, "m1", 52.5, 53, () => true);
		expect(sleeps()).toEqual(["POST /api/servers/m1/hibernate"]);
	});

	test("always-on servers and servers that do not sleep by themselves stay up", async () => {
		const { sleeper, calls, sleeps } = sleeperOf(
			{
				e1: { status: "active" },
				m1: { autoHibernate: false, status: "active" },
			},
			["e1"]
		);
		await beats(sleeper, "e1", 50, 58, () => true);
		await beats(sleeper, "m1", 50, 58, () => true);
		expect(sleeps()).toEqual([]);
		expect(calls.length).toBeGreaterThan(0);
	});

	test("a server in no pool is not looked up on every heartbeat", async () => {
		const { sleeper, calls } = sleeperOf({
			e1: { status: "active" },
			m1: { status: "active" },
			m2: { status: "active" },
		});
		await beats(sleeper, "missions-vm-1", 40, 58, () => true);
		// One look at each server of the pools, then none for ten minutes.
		expect(calls).toEqual([
			"GET /api/servers/m1",
			"GET /api/servers/m2",
			"GET /api/servers/e1",
		]);
	});

	test("a sleep is sent once", async () => {
		const { sleeper, sleeps } = sleeperOf({ m1: { status: "active" } });
		await beats(sleeper, "m1", 50, 58, () => true);
		await beats(sleeper, "m1", 58.5, 59, () => true);
		expect(sleeps()).toHaveLength(1);
	});
});
