import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";

import {
	alchemyFleet,
	heartbeat,
	mercs,
	playlist,
	queue,
	type QueueAnswer,
	resetQueue,
	seedServers,
	signIn,
} from "./queue-routes-harness";
import {
	database,
	postJson,
	queueTuning,
	request,
	syncToken,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// The queue with the Alchemy fleet: waking sleeping servers and what happens
// when Alchemy fails.

useRenownRoutes();

// After the harness: it sets the environment this module reads as it loads.
const { forgetLiveCounts } = await import("./live-counts");

/** A report of the empty `teufort-01` at a time. */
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

/** The servers the server list and the live counts show now. */
async function shownServers(): Promise<{
	counted: string[];
	listed: string[];
}> {
	const list = (await (await request("/api/renown/activity")).json()) as {
		servers: { id: string }[];
	};
	const counts = (await (await request("/api/renown/live-counts")).json()) as {
		servers: { serverId: string }[];
	};
	return {
		counted: counts.servers.map((server) => server.serverId),
		listed: list.servers.map((server) => server.id),
	};
}

const SHOWN = { counted: ["teufort-01"], listed: ["teufort-01"] };
const HIDDEN = { counted: [], listed: [] };

/**
 * Four minutes of heartbeats of the empty `teufort-01`, in the last minutes of
 * its paid hour. Answers how often Alchemy was told to put it to sleep.
 */
async function sleepsWhileEmpty(start: number): Promise<number> {
	const alchemy = alchemyFleet({ pools: "missions=teufort-01" });
	alchemy.statuses.set("teufort-01", "active");
	database.clear("renown_server_heartbeats");
	for (let beat = 0; beat <= 8; beat++) {
		await reportAt(start + beat * 30_000, 105 + beat);
	}
	return alchemy.calls.filter((call) => call.endsWith("/hibernate")).length;
}

describe("A server Renown put to sleep", () => {
	beforeEach(() => {
		resetQueue();
		forgetLiveCounts();
	});
	afterEach(() => {
		forgetLiveCounts();
		setSystemTime();
	});

	test("is not shown, whatever it still reports on its way down, and shows as soon as it wakes", async () => {
		const start = Date.now();
		await reportAt(start - 30_000, 104);
		expect(await shownServers()).toEqual(SHOWN);
		// The sleep is sent at the seventh report; two more come after it.
		expect(await sleepsWhileEmpty(start)).toBe(1);
		expect(await shownServers()).toEqual(HIDDEN);
		// It wakes, and counts its reports from the start again.
		await reportAt(start + 270_000, 1);
		expect(await shownServers()).toEqual(SHOWN);
	});

	test("shows again when it did not sleep after all", async () => {
		const start = Date.now();
		expect(await sleepsWhileEmpty(start)).toBe(1);
		// Still up more than 2 minutes after the sleep, in its next paid hour.
		await reportAt(start + 330_000, 130);
		expect(await shownServers()).toEqual(SHOWN);
	});

	test("shows again when a merc got on it", async () => {
		const start = Date.now();
		expect(await sleepsWhileEmpty(start)).toBe(1);
		await reportAt(start + 250_000, 114, { players: 1, status: "live" });
		expect(await shownServers()).toEqual(SHOWN);
	});
});

describe("Queue and lobby", () => {
	beforeEach(resetQueue);

	test("a woken server whose last report is from before it slept wakes no second server", async () => {
		const alchemy = alchemyFleet({ pools: "missions=teufort-01,teufort-02" });
		const start = Date.now();
		setSystemTime(new Date(start));
		// teufort-01 reported just before it fell asleep.
		seedServers(heartbeat({ players: 0, syncedAt: new Date(start - 5000) }));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(joined.data.ticket).toMatchObject({
			match: null,
			stage: "starting",
		});
		expect(alchemy.wakes()).toHaveLength(1);

		// The machine is up, the game still loads a map. The old report is
		// fresh enough to seat on, but it is from before the wake.
		alchemy.statuses.set("teufort-01", "active");
		setSystemTime(new Date(start + 50_000));
		const loading = await queue();
		expect(loading.data.ticket).toMatchObject({
			match: null,
			stage: "starting",
		});

		// Later the old report is too old to seat on. The server still counts
		// as coming up, so the other server stays asleep.
		setSystemTime(new Date(start + 90_000));
		const later = await queue();
		expect(later.data.ticket).toMatchObject({ match: null, stage: "starting" });
		expect(alchemy.wakes()).toHaveLength(1);

		// The game reports: the player gets the slot.
		seedServers(heartbeat({ players: 0, syncedAt: new Date(start + 95_000) }));
		setSystemTime(new Date(start + 100_000));
		const seated = await queue();
		expect(seated.data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("nobody is matched on a server that was just put to sleep (#1158)", async () => {
		const alchemy = alchemyFleet({ pools: "missions=teufort-01" });
		// As in the seconds after the sleep: Alchemy last said it is up.
		alchemy.statuses.set("teufort-01", "active");
		const asleep = { ...heartbeat({ players: 0 }), asleepAt: new Date() };
		seedServers(asleep);
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "missions" });
		expect(joined.data.ticket).toMatchObject({ match: null });
		// Its next report ends the sleep, and the merc gets their slot.
		seedServers({ ...asleep, asleepAt: null });
		expect((await queue()).data.ticket).toMatchObject({
			match: { serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("a server taken for a private game does not hold back the next one", async () => {
		const alchemy = alchemyFleet({ pools: "missions=teufort-01,teufort-02" });
		alchemy.statuses.set("teufort-01", "active");
		seedServers({ ...heartbeat({ players: 0 }), private: true });
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "missions" });
		// Nobody is seated on the private server, and the other one starts.
		expect(joined.data.ticket).toMatchObject({
			match: null,
			stage: "starting",
		});
		expect(alchemy.wakes()).toHaveLength(1);
		expect(alchemy.wakes()[0]).toContain("teufort-02");
		expect(playlist(joined.data, "missions")).toMatchObject({
			openSlots: 0,
			servers: 0,
		});
	});

	test("an empty server stays awake while it loads a party's mission", async () => {
		const start = Date.now();
		expect(await sleepsWhileEmpty(start)).toBe(1);

		const later = start + 3_600_000;
		database.seed("renown_queue_tickets", [
			{
				_id: mercs[0].steamId,
				match: {
					expiresAt: new Date(later + 300_000),
					preparingSince: new Date(later),
					serverId: "teufort-01",
				},
			},
		]);
		expect(await sleepsWhileEmpty(later)).toBe(0);
	});

	test("a wake that fails but may have started a server counts against the limits", async () => {
		const alchemy = alchemyFleet({
			pools: "blitz=pool-b;missions=pool-m;expeditions=pool-e",
			wakeFails: true,
		});
		queueTuning.playerWakesPerHour = 1;
		signIn(mercs[4]);
		for (const playlistId of ["blitz", "missions", "expeditions"]) {
			const moved = await queue("/api/renown/queue", { playlistId });
			expect(moved.response.status).toBe(200);
		}
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("the Alchemy fleet wakes a sleeping server for a player who queues", async () => {
		const alchemy = alchemyFleet();
		const before = (await (
			await request("/api/renown/lobby")
		).json()) as QueueAnswer["lobby"];
		expect(
			before.playlists.find((entry) => entry.playlistId === "blitz")?.fleet
		).toBe("idle");
		expect(
			before.playlists.find((entry) => entry.playlistId === "missions")?.fleet
		).toBe("off");
		expect(alchemy.wakes()).toEqual([]);

		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket).toMatchObject({
			match: null,
			position: 1,
			stage: "starting",
		});
		expect(joined.data.ticket?.etaSeconds).toBeGreaterThan(0);
		expect(playlist(joined.data, "blitz")?.fleet).toBe("starting");
		expect(alchemy.wakes()).toHaveLength(1);
		expect(alchemy.calls.every((call) => call.includes(".example/"))).toBe(
			true
		);

		// A second player and more looks wake nothing else.
		signIn(mercs[1]);
		const second = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(second.data.ticket).toMatchObject({
			position: 2,
			stage: "starting",
		});
		await queue();
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("the queue keeps working while Alchemy does not answer", async () => {
		const alchemy = alchemyFleet({ down: true });
		seedServers(heartbeat({ players: 6 }));
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket).toMatchObject({ stage: "searching" });

		const lobby = await request("/api/renown/lobby");
		expect(lobby.status).toBe(200);
		expect(
			playlist(
				{ lobby: (await lobby.json()) as QueueAnswer["lobby"], ticket: null },
				"blitz"
			)?.fleet
		).toBe("busy");
		expect(alchemy.wakes()).toEqual([]);
	});

	test("a server that sleeps on Alchemy takes no players, whatever it reported last", async () => {
		const alchemy = alchemyFleet();
		// The last report of the server is two minutes old and shows room.
		seedServers(
			heartbeat({
				label: "Example Blitz",
				players: 0,
				playlistId: "blitz",
				serverId: "blitz-pool-1",
				syncedAt: new Date(Date.now() - 40_000),
			})
		);
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", { playlistId: "blitz" });
		expect(joined.data.ticket).toMatchObject({
			match: null,
			stage: "starting",
		});
		expect(playlist(joined.data, "blitz")).toMatchObject({
			openSlots: 0,
			servers: 0,
		});
		expect(alchemy.wakes()).toHaveLength(1);
	});

	test("an Alchemy address the SDK refuses turns the fleet off, not the queue", async () => {
		const alchemy = alchemyFleet();
		testEnv.ALCHEMY_API_URL = "http://alchemy-plain.example";
		seedServers(heartbeat({ players: 5 }));
		expect((await request("/api/renown/lobby")).status).toBe(200);
		signIn(mercs[0]);
		const joined = await queue("/api/renown/queue", {
			playlistId: "missions",
		});
		expect(joined.response.status).toBe(200);
		expect(joined.data.ticket?.stage).toBe("ready");
		expect(playlist(joined.data, "blitz")?.fleet).toBe("off");
		expect(alchemy.calls).toEqual([]);
	});
});
