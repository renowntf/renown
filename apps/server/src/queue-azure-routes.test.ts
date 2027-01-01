import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import type { Db } from "mongodb";

import {
	heartbeat,
	mercs,
	playlist,
	queue,
	resetQueue,
	signIn,
} from "./queue-routes-harness";
import {
	database,
	postJson,
	syncToken,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// The queue with the one Azure machine (services/azure-fleet.ts): a start from
// zero, a start that fails, and the release of an empty server. Only Azure's
// network is replaced. Example data only.

useRenownRoutes();

// After the harness: it sets the environment this module reads as it loads.
const { forgetLiveCounts } = await import("./live-counts");
const { alertStaleStaffSync } = await import("./staff-alert");

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const SERVER = "teufort-01";
const OWNER = "76561198000009099";
const env: Record<string, unknown> = testEnv;
const SETTINGS = [
	"AZURE_CLIENT_ID",
	"AZURE_CLIENT_SECRET",
	"AZURE_TENANT_ID",
	"RENOWN_AZURE_SERVER",
	"RENOWN_AZURE_VM",
];
let machines = 0;

/** Turns the Azure fleet on, with a machine of its own for each test. */
function azureFleet(power: string) {
	const azure = { power, refuses: false, releases: 0, starts: 0 };
	globalThis.fetch = (async (input: string) => {
		const { host, pathname } = new URL(input);
		if (host === "login.microsoftonline.com") {
			return Response.json({ access_token: "example", expires_in: 3599 });
		}
		if (pathname === env.RENOWN_AZURE_VM) {
			return Response.json({
				properties: {
					instanceView: {
						statuses: [{ code: `PowerState/${azure.power}` }],
					},
				},
			});
		}
		if (pathname.endsWith("/deallocate")) {
			azure.releases += 1;
			azure.power = "deallocated";
			return new Response(null, { status: 202 });
		}
		if (!pathname.endsWith("/start")) {
			return new Response(null, { status: 404 });
		}
		azure.starts += 1;
		if (azure.refuses) {
			return Response.json(
				{ error: { code: "AllocationFailed" } },
				{ status: 409 }
			);
		}
		azure.power = "running";
		return new Response(null, { status: 202 });
	}) as typeof globalThis.fetch;
	machines += 1;
	env.RENOWN_FLEET = "azure";
	env.AZURE_CLIENT_ID = "example-client";
	env.AZURE_CLIENT_SECRET = "example-secret";
	env.AZURE_TENANT_ID = "example-tenant";
	env.RENOWN_AZURE_SERVER = SERVER;
	env.RENOWN_AZURE_VM = `/subscriptions/example/resourceGroups/example/providers/Microsoft.Compute/virtualMachines/example-${machines}`;
	return azure;
}

/** A report of the empty server at a time. */
async function reportAt(
	at: number,
	sequence: number,
	fields: Record<string, unknown> = {}
): Promise<void> {
	const now = new Date(at);
	setSystemTime(now);
	const response = await postJson(
		"/api/renown/server-heartbeat",
		{
			...heartbeat({ players: 0, status: "quiet" }),
			sequence,
			syncedAt: now.toISOString(),
			...fields,
		},
		{ authorization: `Bearer ${syncToken}` }
	);
	expect(response.status).toBe(202);
}

/** Reports of the empty server, one every 30 seconds for 10 minutes. */
async function emptyForTenMinutes(start: number): Promise<number> {
	for (let beat = 0; beat <= 20; beat++) {
		await reportAt(start + beat * 30 * SECOND, 100 + beat);
	}
	return start + 10 * MINUTE;
}

const notices = (steamId: string) =>
	database
		.documents("renown_notifications")
		.filter((doc) => doc.steamId === steamId);
const row = () => database.documents("renown_server_heartbeats")[0];

const join = () => queue("/api/renown/queue", { playlistId: "missions" });

describe("the queue and the one Azure machine", () => {
	beforeEach(() => {
		resetQueue();
		forgetLiveCounts();
		database.seed("renown_staff_admins", [
			{
				_id: OWNER,
				addedBy: { id: "example", name: "Example" },
				flags: "z",
				immunity: 99,
				name: "Example Owner",
				role: "owner",
				servers: ["*"],
				steamId: OWNER,
				updatedAt: new Date(),
			},
		]);
	});
	afterEach(() => {
		for (const name of SETTINGS) {
			env[name] = undefined;
		}
		forgetLiveCounts();
		resetQueue();
	});

	test("a start from zero: the merc waits, then gets a slot on the server's first report", async () => {
		const azure = azureFleet("deallocated");
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[0]);
		expect((await join()).data.ticket).toMatchObject({
			etaSeconds: 300,
			match: null,
			stage: "starting",
		});
		setSystemTime(new Date(start + 150 * SECOND));
		expect((await queue()).data.ticket).toMatchObject({
			etaSeconds: 150,
			stage: "starting",
		});
		await reportAt(start + 180 * SECOND, 1);
		setSystemTime(new Date(start + 182 * SECOND));
		expect((await queue()).data.ticket).toMatchObject({
			match: { serverId: SERVER },
			stage: "ready",
		});
		expect(azure.starts).toBe(1);
	});

	test("a start that fails three times frees the queue, with a message and one card for staff", async () => {
		const azure = azureFleet("deallocated");
		azure.refuses = true;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[1]);
		expect((await join()).data.ticket?.stage).toBe("starting");
		setSystemTime(new Date(start + 30 * SECOND));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		setSystemTime(new Date(start + 60 * SECOND));
		const freed = await queue();
		expect(azure.starts).toBe(3);
		expect(freed.data.ticket).toBeNull();
		expect(playlist(freed.data, "missions")?.fleet).toBe("off");
		expect(database.documents("renown_queue_tickets")).toEqual([]);
		expect(notices(mercs[1].steamId)).toMatchObject([
			{
				body: "The game server could not start, so you left the queue. Try again later.",
				kind: "queue_left",
			},
		]);
		expect(notices(OWNER)).toMatchObject([
			{ title: "The game server did not start" },
		]);

		// Nobody gets in line for it until it may be tried again.
		expect((await join()).response.status).toBe(409);
		azure.refuses = false;
		setSystemTime(new Date(start + 17 * MINUTE));
		expect((await join()).data.ticket?.stage).toBe("starting");
		expect(notices(OWNER)).toHaveLength(1);
	});

	test("a whole party is let go at once, and each of them is told", async () => {
		const azure = azureFleet("deallocated");
		azure.refuses = true;
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[3]);
		await join();
		const [ticket] = database.documents("renown_queue_tickets");
		const party = [mercs[3].steamId, mercs[4].steamId];
		database.seed(
			"renown_queue_tickets",
			party.map((steamId) => ({ ...ticket, _id: steamId, partyId: "party-1" }))
		);
		for (const seconds of [30, 60]) {
			setSystemTime(new Date(start + seconds * SECOND));
			await queue();
		}
		expect(database.documents("renown_queue_tickets")).toEqual([]);
		for (const steamId of party) {
			expect(notices(steamId)).toMatchObject([{ kind: "queue_left" }]);
		}
	});

	test("a server that never reports does not keep its players in line", async () => {
		const azure = azureFleet("deallocated");
		const start = Date.now();
		setSystemTime(new Date(start));
		signIn(mercs[2]);
		await join();
		setSystemTime(new Date(start + 5 * MINUTE));
		expect((await queue()).data.ticket?.stage).toBe("starting");
		setSystemTime(new Date(start + 10 * MINUTE));
		expect((await queue()).data.ticket).toBeNull();
		expect(notices(mercs[2].steamId)).toHaveLength(1);
		expect(azure).toMatchObject({ releases: 0, starts: 1 });
	});

	test("an empty server is released after 10 minutes, and staff hear nothing of it", async () => {
		const azure = azureFleet("running");
		const start = Date.now();
		const end = await emptyForTenMinutes(start);
		expect(azure.releases).toBe(1);
		expect(row()?.asleepAt).toEqual(new Date(end));
		database.seed("renown_staff_sync", [
			{ _id: SERVER, lastSyncAt: new Date(end), serverId: SERVER },
		]);
		const db = database as unknown as Db;
		const later = new Date(end + 60 * MINUTE);
		expect(await alertStaleStaffSync(db, [SERVER], later)).toBe(0);
	});

	test("somebody still loading in keeps the server", async () => {
		const azure = azureFleet("running");
		const start = Date.now();
		for (let beat = 0; beat < 20; beat++) {
			await reportAt(start + beat * 30 * SECOND, 100 + beat);
		}
		await reportAt(start + 10 * MINUTE, 120, { connecting: 1 });
		await reportAt(start + 11 * MINUTE, 121);
		expect(azure.releases).toBe(0);
	});

	test("the last look before the release keeps a server somebody is on", async () => {
		const azure = azureFleet("running");
		const start = Date.now();
		// A spectator: in the live report, and in no heartbeat's count.
		database.seed("renown_live_matches", [
			{
				_id: SERVER,
				steamIds: [mercs[3].steamId],
				syncedAt: new Date(start + 9 * MINUTE),
			},
		]);
		await emptyForTenMinutes(start);
		expect(azure.releases).toBe(0);
		expect(row()?.asleepAt ?? null).toBeNull();
	});

	test("with a setting missing nothing is called, and the queue says no server runs", async () => {
		const azure = azureFleet("deallocated");
		env.AZURE_CLIENT_SECRET = undefined;
		signIn(mercs[4]);
		expect((await join()).response.status).toBe(409);
		expect(azure.starts).toBe(0);
	});
});
