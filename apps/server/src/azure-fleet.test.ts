import { afterEach, describe, expect, test } from "bun:test";

import {
	AzureFleet,
	FAILED_FOR_MS,
	RELEASE_AFTER_MS,
	START_BUDGET_MS,
	START_RETRY_MS,
} from "./services/azure-fleet";
import {
	AzureMachine,
	type AzurePower,
	AzureRefusal,
} from "./services/azure-machine";

// The one Azure machine of the queue: when it is started, what happens when
// that fails, and when it is released. Example data only.

const SERVER = "teufort-01";
const SECOND = 1000;
const NOW = Date.parse("2026-12-20T12:00:00.000Z");
const LIVE = [{ connectAddress: "203.0.113.5:27015", serverId: SERVER }];

/** A machine that does what the test says, and counts what it was asked. */
function fakeMachine(power: AzurePower) {
	const machine = {
		breaks: null as Error | null,
		deallocate: async (): Promise<void> => {
			machine.releases += 1;
			machine.power = "deallocating";
		},
		power,
		releases: 0,
		start: async (): Promise<void> => {
			machine.starts += 1;
			if (machine.breaks) {
				throw machine.breaks;
			}
			machine.power = "starting";
		},
		starts: 0,
	};
	const fleet = new AzureFleet(
		{
			deallocate: machine.deallocate,
			power: async () => machine.power,
			start: machine.start,
		},
		SERVER
	);
	/** A player waits: the queue asks for a server. */
	const wanted = (now: number, live: typeof LIVE = []) =>
		fleet.look(live, true, 10, now);
	/** Somebody looks at the lobby. */
	const seen = (now: number, live: typeof LIVE = []) =>
		fleet.look(live, false, 10, now);
	const beat = (
		now: number,
		fields: { empty?: boolean; sentAt?: Date; serverId?: string } = {}
	) =>
		fleet.heartbeat(
			{
				connectAddress: "203.0.113.5:27015",
				empty: true,
				sequence: 1,
				serverId: SERVER,
				...fields,
			},
			now
		);
	/** Empty reports every 30 seconds for `ms`; the last answer. */
	const emptyFor = async (from: number, ms: number) => {
		let last = "keep";
		for (let at = from; at <= from + ms; at += 30 * SECOND) {
			last = await beat(at);
		}
		return last;
	};
	return { beat, emptyFor, fleet, machine, seen, wanted };
}

describe("a start from zero", () => {
	test("starts for a player, and waits for the game server's own report", async () => {
		const { beat, fleet, machine, seen, wanted } = fakeMachine("deallocated");
		expect(await seen(NOW)).toMatchObject({ state: "idle", woke: false });
		expect(machine.starts).toBe(0);

		expect(await wanted(NOW)).toMatchObject({
			etaSeconds: 300,
			state: "starting",
			woke: true,
		});
		// Asked again on every pass: one start, and one that counts.
		expect(await wanted(NOW + 10 * SECOND)).toMatchObject({
			etaSeconds: 290,
			state: "starting",
			woke: false,
		});
		expect(machine.starts).toBe(1);

		// The machine runs; its last report is from before it was released.
		machine.power = "running";
		expect(await wanted(NOW + 60 * SECOND, LIVE)).toMatchObject({
			asleep: [SERVER],
			state: "starting",
		});
		await beat(NOW + 200 * SECOND, { empty: false });
		expect(await seen(NOW + 201 * SECOND, LIVE)).toMatchObject({
			asleep: [],
			state: "busy",
		});
		expect(fleet.takeNotes()).toEqual([
			{
				level: "info",
				text: "The game server reported 200 s after its start, 200 s after the queue asked for it",
			},
		]);
	});

	test("the next start counts down from the time the last one took", async () => {
		const { beat, machine, wanted } = fakeMachine("deallocated");
		await wanted(NOW);
		await beat(NOW + 120 * SECOND);
		machine.power = "deallocated";
		const again = await wanted(NOW + 3600 * SECOND);
		expect(again).toMatchObject({ etaSeconds: 120, state: "starting" });
	});

	test("waits for a release that is under way, then starts", async () => {
		const { machine, wanted } = fakeMachine("deallocating");
		expect(await wanted(NOW)).toMatchObject({ state: "starting", woke: true });
		expect(machine.starts).toBe(0);
		machine.power = "deallocated";
		await wanted(NOW + 30 * SECOND);
		expect(machine.starts).toBe(1);
	});

	test("a cap of 0 starts nothing", async () => {
		const { fleet, machine } = fakeMachine("deallocated");
		expect((await fleet.look([], true, 0, NOW)).state).toBe("busy");
		expect(machine.starts).toBe(0);
	});
});

describe("a start that fails", () => {
	test("a refused start is sent three times, then the fleet is off for a while", async () => {
		const { machine, wanted } = fakeMachine("deallocated");
		machine.breaks = new AzureRefusal("no");
		expect((await wanted(NOW)).state).toBe("starting");
		// Not before the time to try again.
		await wanted(NOW + 10 * SECOND);
		expect(machine.starts).toBe(1);
		expect((await wanted(NOW + START_RETRY_MS)).state).toBe("starting");
		const failedAt = NOW + 2 * START_RETRY_MS;
		expect(await wanted(failedAt)).toMatchObject({ failedAt, state: "off" });
		expect(machine.starts).toBe(3);

		expect((await wanted(failedAt + 60 * SECOND)).state).toBe("off");
		expect(machine.starts).toBe(3);
		// Then a player may have it tried again.
		machine.breaks = null;
		const later = await wanted(failedAt + FAILED_FOR_MS);
		expect(later).toMatchObject({ state: "starting", woke: true });
		expect(machine.starts).toBe(4);
	});

	test("a start that does not take is sent again", async () => {
		const { machine, wanted } = fakeMachine("deallocated");
		machine.breaks = new Error("No clear answer");
		await wanted(NOW);
		await wanted(NOW + 60 * SECOND);
		expect(machine.starts).toBe(1);
		await wanted(NOW + 95 * SECOND);
		expect(machine.starts).toBe(2);
	});

	test("a server that never reports: failed, and the machine is left as it is", async () => {
		const { beat, machine, seen, wanted } = fakeMachine("deallocated");
		await wanted(NOW);
		machine.power = "running";
		const failedAt = NOW + START_BUDGET_MS;
		expect(await wanted(failedAt)).toMatchObject({ failedAt, state: "off" });
		// Nothing says nobody is on it: no second start and no stop.
		expect((await wanted(failedAt + FAILED_FOR_MS)).state).toBe("off");
		expect(machine).toMatchObject({ releases: 0, starts: 1 });
		// Its first report ends that.
		await beat(failedAt + FAILED_FOR_MS + SECOND, { empty: false });
		const up = await seen(failedAt + FAILED_FOR_MS + 2 * SECOND, LIVE);
		expect(up.state).toBe("busy");
	});
});

describe("the release of an empty server", () => {
	test("after the whole time, and only when the last look agrees", async () => {
		const { emptyFor, fleet, machine } = fakeMachine("running");
		expect(await emptyFor(NOW, RELEASE_AFTER_MS - 30 * SECOND)).toBe("keep");
		const end = NOW + RELEASE_AFTER_MS;
		expect(await emptyFor(end, 0)).toBe("release");
		// Somebody got on it since that report.
		expect(await fleet.release(false, end)).toBe(false);
		fleet.lookedAgain();
		expect(machine.releases).toBe(0);

		const next = end + 30 * SECOND;
		expect(await emptyFor(next, RELEASE_AFTER_MS)).toBe("release");
		expect(await fleet.release(true, next + RELEASE_AFTER_MS)).toBe(true);
		fleet.lookedAgain();
		expect(machine.releases).toBe(1);
	});

	test("seats nobody while the last look runs, and reports after it offer no place", async () => {
		const { beat, emptyFor, fleet, seen } = fakeMachine("running");
		const end = NOW + RELEASE_AFTER_MS;
		await emptyFor(NOW, RELEASE_AFTER_MS);
		expect((await seen(end, LIVE)).asleep).toEqual([SERVER]);
		await fleet.release(true, end);
		fleet.lookedAgain();
		expect(await beat(end + 30 * SECOND)).toBe("gone");
		expect(await beat(end + 150 * SECOND)).toBe("gone");
		expect((await seen(end + 151 * SECOND, LIVE)).asleep).toEqual([SERVER]);
	});

	test("somebody on it, a gap in the reports or an old report starts the time again", async () => {
		const { beat, emptyFor } = fakeMachine("running");
		await emptyFor(NOW, RELEASE_AFTER_MS - 60 * SECOND);
		await beat(NOW + RELEASE_AFTER_MS - 30 * SECOND, { empty: false });
		expect(await beat(NOW + RELEASE_AFTER_MS)).toBe("keep");

		const afterGap = NOW + RELEASE_AFTER_MS + 240 * SECOND;
		expect(await emptyFor(afterGap, RELEASE_AFTER_MS - 30 * SECOND)).toBe(
			"keep"
		);
		const end = afterGap + RELEASE_AFTER_MS;
		const old = new Date(end - 90 * SECOND);
		expect(await beat(end, { sentAt: old })).toBe("keep");
		expect(await beat(end + 30 * SECOND)).toBe("keep");
	});

	test("not while the queue wants a server, and never for another server", async () => {
		const { beat, emptyFor, wanted } = fakeMachine("running");
		await emptyFor(NOW, RELEASE_AFTER_MS - 30 * SECOND);
		const end = NOW + RELEASE_AFTER_MS;
		await wanted(end - 20 * SECOND, LIVE);
		expect(await beat(end)).toBe("keep");
		for (let at = end; at <= end + RELEASE_AFTER_MS; at += 30 * SECOND) {
			expect(await beat(at, { serverId: "other-01" })).toBe("keep");
		}
	});
});

describe("the calls to Azure", () => {
	const realFetch = globalThis.fetch;
	const settings = {
		clientId: "example-client",
		clientSecret: "example-secret",
		tenantId: "example-tenant",
		vm: "/subscriptions/example/resourceGroups/example/providers/Microsoft.Compute/virtualMachines/example",
	};
	const calls: Request[] = [];

	/** Answers the sign-in, and everything else with `answer`. */
	function azureAnswers(answer: () => Response): AzureMachine {
		calls.length = 0;
		globalThis.fetch = (async (input: string, init?: RequestInit) => {
			const call = new Request(input, init);
			calls.push(call);
			return call.url.startsWith("https://login.microsoftonline.com/")
				? Response.json({ access_token: "example-token", expires_in: 3599 })
				: answer();
		}) as typeof globalThis.fetch;
		return new AzureMachine(settings);
	}

	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("reads the state, starts and deallocates with one token", async () => {
		const machine = azureAnswers(() =>
			Response.json({
				statuses: [
					{ code: "ProvisioningState/succeeded" },
					{ code: "PowerState/deallocated" },
				],
			})
		);
		expect(await machine.power(NOW)).toBe("deallocated");
		await machine.start(NOW + SECOND);
		await machine.deallocate(NOW + 2 * SECOND);
		const base = `https://management.azure.com${settings.vm}`;
		expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
			"POST https://login.microsoftonline.com/example-tenant/oauth2/v2.0/token",
			`GET ${base}/instanceView?api-version=2025-04-01`,
			`POST ${base}/start?api-version=2025-04-01`,
			`POST ${base}/deallocate?api-version=2025-04-01`,
		]);
		expect(calls[1]?.headers.get("authorization")).toBe("Bearer example-token");
		const signIn = new URLSearchParams(await calls[0]?.text());
		expect(Object.fromEntries(signIn)).toEqual({
			client_id: "example-client",
			client_secret: "example-secret",
			grant_type: "client_credentials",
			scope: "https://management.azure.com/.default",
		});
		// A token is asked for again before it ends.
		await machine.power(NOW + 3400 * SECOND);
		expect(calls).toHaveLength(6);
	});

	test("a refusal says its code and nothing of the machine", async () => {
		const machine = azureAnswers(() =>
			Response.json(
				{ error: { code: "AuthorizationFailed", message: settings.vm } },
				{ status: 403 }
			)
		);
		const error = await machine.start(NOW).catch((thrown: unknown) => thrown);
		expect(error).toBeInstanceOf(AzureRefusal);
		expect((error as Error).message).toBe(
			"Azure answered 403 (AuthorizationFailed) to start"
		);
	});

	test("a server error leaves open whether the start took effect", async () => {
		const machine = azureAnswers(() => new Response("", { status: 503 }));
		const error = await machine.start(NOW).catch((thrown: unknown) => thrown);
		expect(error).toBeInstanceOf(Error);
		expect(error).not.toBeInstanceOf(AzureRefusal);
	});
});
